import { api, session, setSession, clearSession } from './api.js';
import { connectRealtime, disconnectRealtime } from './realtime.js';
import { avatar, esc, icon, toast } from './ui.js';
import { renderAuth } from './views/auth.js';
import { renderOverview as renderDesignerOverview, renderPortfolio, renderClients, renderClientDetail, renderCollections } from './views/designer.js';
import { renderOverview as renderAdminOverview, renderDesigners, renderAnalytics } from './views/admin.js';
import { renderOverview as renderCustomerOverview, renderAtelier, renderProfile } from './views/customer.js';
import { renderOrders, renderOrderDetail } from './views/orders.js';
import { renderMessages } from './views/messages.js';
import { renderNotifications } from './views/notifications.js';
import { renderSettings } from './views/settings.js';

const appRoot = document.getElementById('app');

const state = {
  cleanups: [],
  currentPath: '',
  unreadNotifications: 0,
  unreadMessages: 0,
  renderToken: 0,
};

const roleLabels = {
  admin: 'Platform admin',
  designer: 'Atelier',
  customer: 'Private client',
};

const navByRole = {
  designer: [
    { label: 'Overview', path: '', icon: 'grid' },
    { label: 'Orders', path: 'orders', icon: 'bag' },
    { label: 'Portfolio', path: 'portfolio', icon: 'image' },
    { label: 'Client book', path: 'clients', icon: 'users' },
    { label: 'Conversations', path: 'messages', icon: 'chat', badge: 'messages' },
    { label: 'Collections', path: 'collections', icon: 'layers' },
    { label: 'Notifications', path: 'notifications', icon: 'bell', badge: 'notifications' },
    { label: 'Settings', path: 'settings', icon: 'sliders' },
  ],
  admin: [
    { label: 'Platform overview', path: '', icon: 'grid' },
    { label: 'Ateliers', path: 'designers', icon: 'shield' },
    { label: 'All orders', path: 'orders', icon: 'bag' },
    { label: 'Analytics', path: 'analytics', icon: 'chart' },
    { label: 'Notifications', path: 'notifications', icon: 'bell', badge: 'notifications' },
    { label: 'Settings', path: 'settings', icon: 'sliders' },
  ],
  customer: [
    { label: 'Overview', path: '', icon: 'grid' },
    { label: 'My orders', path: 'orders', icon: 'bag' },
    { label: 'My atelier', path: 'atelier', icon: 'needle' },
    { label: 'Conversations', path: 'messages', icon: 'chat', badge: 'messages' },
    { label: 'Measurements & patterns', path: 'profile', icon: 'ruler' },
    { label: 'Notifications', path: 'notifications', icon: 'bell', badge: 'notifications' },
    { label: 'Settings', path: 'settings', icon: 'sliders' },
  ],
};

const routesByRole = {
  designer: {
    '': { title: 'Atelier overview', subtitle: 'Your commissions, clients and collection calendar', render: renderDesignerOverview },
    orders: { title: 'Order workflow', subtitle: 'Move each commission through the atelier stages', render: renderOrders },
    portfolio: { title: 'Portfolio', subtitle: 'Publish the pieces that define your house', render: renderPortfolio },
    clients: { title: 'Client book', subtitle: 'Measurements, patterns and fabric records', render: renderClients },
    collections: { title: 'Collections', subtitle: 'Deadlines, launches and linked commissions', render: renderCollections },
    messages: { title: 'Client conversations', subtitle: 'Realtime atelier messaging', render: renderMessages },
    notifications: { title: 'Notifications', subtitle: 'Workflow guide, payments and deadlines', render: renderNotifications },
    settings: { title: 'Settings', subtitle: 'Atelier profile, invite code and account security', render: renderSettings },
  },
  admin: {
    '': { title: 'Platform overview', subtitle: 'Every atelier, order and automation signal in one place', render: renderAdminOverview },
    designers: { title: 'Atelier control', subtitle: 'Verify, suspend and monitor every house on the platform', render: renderDesigners },
    orders: { title: 'Platform orders', subtitle: 'Monitor workflow, payments and delivery risk', render: renderOrders },
    analytics: { title: 'Analytics', subtitle: 'Revenue, pipeline health and stage bottlenecks', render: renderAnalytics },
    notifications: { title: 'Notifications', subtitle: 'Platform alerts and workflow guidance', render: renderNotifications },
    settings: { title: 'Settings', subtitle: 'Your administrator account', render: renderSettings },
  },
  customer: {
    '': { title: 'Welcome back', subtitle: 'Your commissions, fittings and payments', render: renderCustomerOverview },
    orders: { title: 'My orders', subtitle: 'Follow every stage your atelier completes', render: renderOrders },
    atelier: { title: 'My atelier', subtitle: 'The house behind your commissions', render: renderAtelier },
    messages: { title: 'Conversations', subtitle: 'Speak directly with your atelier', render: renderMessages },
    profile: { title: 'Measurements & patterns', subtitle: 'Your persistent fit archive', render: renderProfile },
    notifications: { title: 'Notifications', subtitle: 'Workflow guide, payments and deadlines', render: renderNotifications },
    settings: { title: 'Settings', subtitle: 'Your account details', render: renderSettings },
  },
};

function parseHash() {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
  return { segments, query: new URLSearchParams(queryPart || '') };
}

export function navigate(path) {
  const target = path.startsWith('#') ? path : `#/${path.replace(/^\//, '')}`;
  if (window.location.hash === target) {
    renderRoute();
    return;
  }
  window.location.hash = target;
}

function cleanup() {
  for (const fn of state.cleanups.splice(0)) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  }
}

function roleHome() {
  return '#/';
}

function paintShellMeta() {
  const user = session.user;
  if (!user) return;
  const role = roleLabels[user.role] || user.role;
  const titleTarget = document.querySelector('[data-user-name]');
  const roleTarget = document.querySelector('[data-user-role]');
  if (titleTarget) titleTarget.textContent = user.name;
  if (roleTarget) roleTarget.textContent = role;
  const sideName = document.querySelector('[data-side-name]');
  if (sideName) sideName.textContent = user.name;
  const sideMeta = document.querySelector('[data-side-meta]');
  if (sideMeta) {
    sideMeta.textContent =
      user.role === 'designer'
        ? session.designer?.atelierName || 'Atelier'
        : user.role === 'customer'
          ? session.designer?.atelierName || 'Client'
          : 'Platform control';
  }
}

function paintBadges() {
  document.querySelectorAll('[data-badge]').forEach((element) => {
    const key = element.dataset.badge;
    const count = key === 'messages' ? state.unreadMessages : state.unreadNotifications;
    element.textContent = count > 9 ? '9+' : String(count);
    element.hidden = !count;
  });
  const bell = document.getElementById('notif-btn');
  if (bell) {
    let badge = bell.querySelector('.badge');
    if (state.unreadNotifications > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'badge';
        bell.appendChild(badge);
      }
      badge.textContent = state.unreadNotifications > 9 ? '9+' : String(state.unreadNotifications);
    } else if (badge) {
      badge.remove();
    }
  }
}

async function refreshBadges() {
  try {
    const [notes, convs] = await Promise.all([api.get('/notifications?limit=1'), api.get('/conversations')]);
    state.unreadNotifications = notes.unreadCount || 0;
    state.unreadMessages = convs.unreadTotal || 0;
    paintBadges();
  } catch {
    /* badge refresh is best effort */
  }
}

async function refreshSession() {
  const payload = await api.get('/auth/me');
  setSession(payload);
  renderShell();
  renderRoute();
}

function renderShell() {
  const user = session.user;
  const nav = navByRole[user.role] || [];
  const atelierName = user.role === 'designer' ? session.designer?.atelierName : session.designer?.atelierName;
  const contextLabel =
    user.role === 'admin'
      ? 'Master platform'
      : user.role === 'designer'
        ? session.designer?.status === 'pending'
          ? 'Verification pending'
          : 'Trading atelier'
        : 'Client access';

  appRoot.innerHTML = `
    <div class="shell">
      <aside class="sidebar" id="sidebar">
        <div class="brand">Mme Couture<span>Hub · Atelier platform</span></div>
        <nav>
          ${nav
            .map(
              (item) => `<a class="nav-link" href="${roleHome()}${item.path}" data-nav="${item.path}">
                ${icon(item.icon, 17)}
                <span>${esc(item.label)}</span>
                ${item.badge ? `<span class="nav-count" data-badge="${item.badge}" hidden></span>` : ''}
              </a>`,
            )
            .join('')}
        </nav>
        <div class="sidebar-foot">
          <div class="atelier-mini">
            ${avatar(user.name, user.avatarColor || '#ab8850', 'on-dark')}
            <div>
              <strong data-side-name>${esc(user.name)}</strong>
              <small data-side-meta>${esc(atelierName || 'Platform control')}</small>
            </div>
          </div>
          <button class="nav-link" data-action="logout">${icon('logout', 17)}<span>Sign out</span></button>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="icon-btn menu-btn" data-action="menu" aria-label="Toggle navigation">${icon('menu')}</button>
          <div class="grow">
            <h1 id="page-title">Overview</h1>
            <p class="page-sub" id="page-sub"></p>
          </div>
          <div class="topbar-actions">
            <span class="chip chip-plain" title="${esc(contextLabel)}">${esc(contextLabel)}</span>
            <button class="icon-btn" id="notif-btn" data-action="notifications" aria-label="Notifications">${icon('bell')}</button>
            <div class="user-chip">
              ${avatar(user.name, user.avatarColor || '#ab8850')}
              <div>
                <strong data-user-name>${esc(user.name)}</strong>
                <small data-user-role>${esc(roleLabels[user.role] || user.role)}</small>
              </div>
            </div>
          </div>
        </header>
        <main class="view" id="view"></main>
      </div>
    </div>`;
  document.querySelector('[data-action="logout"]').addEventListener('click', logout);
  document.querySelector('[data-action="menu"]').addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.toggle('open');
  });
  document.querySelector('[data-action="notifications"]').addEventListener('click', openNotificationsDrawer);
  document.querySelectorAll('[data-nav]').forEach((link) => {
    link.addEventListener('click', () => {
      document.getElementById('sidebar')?.classList.remove('open');
    });
  });
  paintBadges();
  refreshBadges();
}

function setPage(title, subtitle) {
  const titleTarget = document.getElementById('page-title');
  const subTarget = document.getElementById('page-sub');
  if (titleTarget) titleTarget.textContent = title;
  if (subTarget) subTarget.textContent = subtitle || '';
  document.title = `${title} · Madame Couture Hub`;
}

function resolveRoute(role, segments) {
  const table = routesByRole[role] || routesByRole.customer;
  const head = segments[0] || '';
  const base = table[head];
  if (!base) return null;

  if (head === 'orders' && segments[1]) {
    return { ...base, title: 'Order detail', subtitle: '', render: (root, ctx) => renderOrderDetail(root, ctx, segments[1]) };
  }
  if (head === 'clients' && segments[1] && role === 'designer') {
    return { ...base, title: 'Client file', subtitle: '', render: (root, ctx) => renderClientDetail(root, ctx, segments[1]) };
  }
  if (head === 'messages' && segments[1]) {
    return { ...base, title: 'Conversation', subtitle: '', render: (root, ctx) => renderMessages(root, { ...ctx, conversationId: segments[1] }) };
  }
  return base;
}

async function renderRoute() {
  if (!session.user) {
    renderAuthScreen();
    return;
  }
  cleanup();
  const { segments, query } = parseHash();
  let route = resolveRoute(session.user.role, segments);
  if (!route) {
    if (window.location.hash && window.location.hash !== '#/') {
      toast('That page does not exist. Returning to your overview.', 'error');
    }
    navigate('/');
    return;
  }
  setPage(route.title, route.subtitle);
  const navPath = segments[0] || '';
  document.querySelectorAll('[data-nav]').forEach((link) => {
    link.classList.toggle('active', link.dataset.nav === navPath);
  });

  const view = document.getElementById('view');
  if (!view) return;
  const token = ++state.renderToken;
  const ctx = {
    session,
    role: session.user.role,
    params: segments.slice(1),
    query,
    navigate,
    setPage,
    refreshSession,
  };
  try {
    const result = await route.render(view, ctx);
    if (token !== state.renderToken) return;
    if (typeof result === 'function') state.cleanups.push(result);
  } catch (error) {
    if (token !== state.renderToken) return;
    if (error.status === 401) return;
    view.innerHTML = `<div class="card"><div class="card-body">
      <h3 style="font-size:24px">This view could not be loaded</h3>
      <p class="muted" style="margin:6px 0 16px">${esc(error.message || 'Unknown error')}</p>
      <button class="btn primary" data-retry>Try again</button>
    </div></div>`;
    view.querySelector('[data-retry]')?.addEventListener('click', renderRoute);
  }
  state.currentPath = segments.join('/');
}

async function openNotificationsDrawer() {
  const root = document.getElementById('drawer-root');
  if (!root) return;
  root.innerHTML = '<div class="drawer-overlay" data-close-drawer></div><aside class="drawer"><div class="drawer-head"><h3>Notifications</h3><button class="icon-btn" data-close-drawer aria-label="Close">' + icon('close') + '</button></div><div class="drawer-body"><div class="empty">Loading…</div></div></aside>';
  const close = () => {
    root.innerHTML = '';
  };
  root.querySelectorAll('[data-close-drawer]').forEach((element) => element.addEventListener('click', close));

  let data;
  try {
    data = await api.get('/notifications?limit=50');
  } catch (error) {
    root.querySelector('.drawer-body').innerHTML = `<div class="empty"><p>${esc(error.message)}</p></div>`;
    return;
  }
  state.unreadNotifications = data.unreadCount || 0;
  paintBadges();
  const body = root.querySelector('.drawer-body');
  body.innerHTML = `
    <div class="spread" style="padding:14px 20px 10px">
      <span class="tiny muted">${data.notifications.length} recent</span>
      ${data.unreadCount ? `<button class="btn small ghost" data-read-all>Mark all read</button>` : ''}
    </div>
    ${
      data.notifications.length
        ? data.notifications
            .map(
              (note) => `<div class="notif-item ${note.readAt ? '' : 'unread'}" data-note="${esc(note.id)}" data-link="${esc(note.link || '')}">
                ${note.readAt ? '<span class="dot" style="background:transparent"></span>' : '<span class="dot"></span>'}
                <div>
                  <strong>${esc(note.title)}</strong>
                  <p>${esc(note.body)}</p>
                  <small>${esc(new Date(note.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}</small>
                </div>
              </div>`,
            )
            .join('')
        : '<div class="empty"><p>No notifications yet. The workflow guide will reach you here.</p></div>'
    }`;
  body.querySelector('[data-read-all]')?.addEventListener('click', async () => {
    await api.post('/notifications/read-all');
    state.unreadNotifications = 0;
    paintBadges();
    openNotificationsDrawer();
  });
  body.querySelectorAll('[data-note]').forEach((item) => {
    item.addEventListener('click', async () => {
      try {
        await api.post(`/notifications/${item.dataset.note}/read`);
      } catch {
        /* ignore */
      }
      state.unreadNotifications = Math.max(0, state.unreadNotifications - 1);
      paintBadges();
      close();
      if (item.dataset.link) navigate(item.dataset.link);
      else refreshCurrentView();
    });
  });
}

function refreshCurrentView() {
  renderRoute();
  refreshBadges();
}

function renderAuthScreen() {
  cleanup();
  const { segments, query } = parseHash();
  // A shared reset link lands on #/reset?token=…; the form reads the token from
  // the URL so the link works in a fresh browser with no session.
  const resetToken = segments[0] === 'reset' ? query.get('token') : null;
  renderAuth(appRoot, {
    resetToken,
    onAuthenticated: async () => {
      connectRealtime(session.token);
      renderShell();
      window.location.hash = '#/';
      renderRoute();
      startRealtimeBridge();
      refreshBadges();
    },
  });
}

function startRealtimeBridge() {
  if (state.realtimeBridged) return;
  state.realtimeBridged = true;

  window.addEventListener('realtime:notification', (event) => {
    if (!session.user) return;
    state.unreadNotifications += 1;
    paintBadges();
    const notification = event.detail;
    toast(notification.title || 'New notification', 'info');
    const path = parseHash().segments[0] || '';
    if (path === 'notifications' || path === '' || path === 'orders') {
      renderRoute();
    }
  });
  window.addEventListener('realtime:activity', () => {
    if (!session.user) return;
    refreshBadges();
  });
  window.addEventListener('realtime:order', () => {
    if (!session.user) return;
    const path = parseHash().segments[0] || '';
    if (path === '' || path === 'orders' || path === 'analytics') renderRoute();
    refreshBadges();
  });
  window.addEventListener('realtime:client', () => {
    if (!session.user) return;
    const path = parseHash().segments[0] || '';
    if (path === 'clients') renderRoute();
  });
  // Another tab of the same user cleared their notifications.
  window.addEventListener('realtime:notifications-read', () => {
    if (!session.user) return;
    state.unreadNotifications = 0;
    paintBadges();
  });
  window.addEventListener('auth:expired', () => {
    disconnectRealtime();
    toast('Your session expired. Please sign in again.', 'error');
    renderAuthScreen();
  });
  window.addEventListener('hashchange', () => {
    if (session.user) renderRoute();
    // Signed out: follow #/reset?token=… links (and any other hash) back into
    // the auth screen so a reset link opened from the same tab renders the form.
    else renderAuthScreen();
  });
}

async function logout() {
  cleanup();
  disconnectRealtime();
  clearSession();
  window.location.hash = '';
  renderAuthScreen();
}

async function boot() {
  if (!session.token) {
    startRealtimeBridge();
    renderAuthScreen();
    return;
  }
  try {
    // `quiet` keeps the boot probe from toasting "session expired" for a token
    // left over from an older run; the handler below just shows the sign-in card.
    const payload = await api.get('/auth/me', { quiet: true });
    setSession(payload);
    connectRealtime(session.token);
    renderShell();
    startRealtimeBridge();
    if (!window.location.hash) window.location.hash = '#/';
    else renderRoute();
    refreshBadges();
  } catch (error) {
    if (error.status !== 401) toast(error.message, 'error');
    clearSession();
    startRealtimeBridge();
    renderAuthScreen();
  }
}

boot();
