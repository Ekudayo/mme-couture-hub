import { api } from '../api.js';
import { emptyState, esc, fmtDate, icon, relative, toast } from '../ui.js';

const typeMeta = {
  order: ['bag', 'accent'],
  order_stage: ['needle', 'warning'],
  order_cancelled: ['close', 'danger'],
  payment: ['chart', 'success'],
  payment_due_soon: ['clock', 'warning'],
  payment_overdue: ['alert', 'danger'],
  milestone: ['clock', 'warning'],
  milestone_due_soon: ['clock', 'warning'],
  milestone_overdue: ['alert', 'danger'],
  message: ['chat', 'info'],
  collection_deadline: ['layers', 'danger'],
  designer_verification: ['shield', 'accent'],
  atelier_status: ['shield', 'info'],
  measurement: ['ruler', 'info'],
  pattern: ['scissors', 'info'],
  client: ['users', 'success'],
  delivery_countdown: ['calendar', 'warning'],
  system: ['sparkle', 'neutral'],
};

export async function renderNotifications(root, ctx) {
  let filter = 'all';
  let notifications = [];
  let unreadCount = 0;

  root.innerHTML = `
    <div class="page-head">
      <div><h2>Notifications</h2><p>Workflow guidance, payment reminders, collection deadlines and atelier approvals.</p></div>
      <div class="page-head-actions"><button class="btn ghost" data-action="read-all">${icon('check', 15)} Mark all read</button></div>
    </div>
    <div class="card">
      <div class="card-head">
        <div class="row" style="gap:7px">
          <button class="btn small primary" data-filter="all">All</button>
          <button class="btn small ghost" data-filter="unread">Unread <span data-unread></span></button>
        </div>
        <span class="chip chip-plain" data-count></span>
      </div>
      <div class="card-body tight" data-region></div>
    </div>`;

  const region = root.querySelector('[data-region]');
  const countChip = root.querySelector('[data-count]');
  const unreadSpan = root.querySelector('[data-unread]');

  const paint = () => {
    const filtered = notifications.filter((note) => (filter === 'unread' ? !note.readAt : true));
    unreadCount = notifications.filter((note) => !note.readAt).length;
    unreadSpan.textContent = unreadCount ? `(${unreadCount})` : '';
    countChip.textContent = `${filtered.length} notification${filtered.length === 1 ? '' : 's'}`;
    if (!filtered.length) {
      region.innerHTML = emptyState(
        filter === 'unread' ? 'You are all caught up' : 'No notifications yet',
        'The workflow guide will deliver stage, payment and deadline reminders here.',
        'bell',
      );
      return;
    }
    region.innerHTML = `<div class="list">
      ${filtered
        .map((note) => {
          const [iconName, tone] = typeMeta[note.type] || typeMeta.system;
          return `<div class="notif-item ${note.readAt ? '' : 'unread'}" data-note="${esc(note.id)}" data-link="${esc(note.link || '')}">
            <div class="kpi-icon" style="width:34px;height:34px;flex:0 0 34px">${icon(iconName, 16)}</div>
            <div class="grow">
              <div class="spread" style="align-items:flex-start">
                <strong>${esc(note.title)}</strong>
                ${note.readAt ? '' : '<span class="chip chip-accent">New</span>'}
              </div>
              <p>${esc(note.body)}</p>
              <small>${esc(relative(note.createdAt))} · ${esc(fmtDate(note.createdAt, { withTime: true }))}</small>
            </div>
          </div>`;
        })
        .join('')}
    </div>`;
    region.querySelectorAll('[data-note]').forEach((item) => {
      item.addEventListener('click', async () => {
        try {
          await api.post(`/notifications/${item.dataset.note}/read`);
          const note = notifications.find((entry) => entry.id === item.dataset.note);
          if (note) note.readAt = new Date().toISOString();
          paint();
        } catch {
          /* ignore */
        }
        if (item.dataset.link) ctx.navigate(item.dataset.link);
      });
    });
  };

  const load = async () => {
    const data = await api.get('/notifications?limit=100');
    notifications = data.notifications;
    paint();
  };

  root.querySelectorAll('[data-filter]').forEach((button) =>
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      root.querySelectorAll('[data-filter]').forEach((entry) => {
        entry.classList.toggle('primary', entry.dataset.filter === filter);
        entry.classList.toggle('ghost', entry.dataset.filter !== filter);
      });
      paint();
    }),
  );
  root.querySelector('[data-action="read-all"]')?.addEventListener('click', async () => {
    try {
      await api.post('/notifications/read-all');
      notifications.forEach((note) => {
        if (!note.readAt) note.readAt = new Date().toISOString();
      });
      paint();
      toast('All notifications marked read.', 'success');
      window.dispatchEvent(new CustomEvent('realtime:activity'));
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  const onNotification = () => load().catch(() => {});
  window.addEventListener('realtime:notification', onNotification);

  await load();
  return () => window.removeEventListener('realtime:notification', onNotification);
}
