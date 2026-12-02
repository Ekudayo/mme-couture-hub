export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (character) => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[character];
  });

export function money(cents, currency = 'USD') {
  const amount = (Number(cents) || 0) / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `$${amount.toLocaleString('en-US')}`;
  }
}

export function compactMoney(cents, currency = 'USD') {
  const amount = (Number(cents) || 0) / 100;
  if (amount >= 1_000_000) return money(cents, currency).replace(/\.\d+/, '') + 'M';
  if (amount >= 10_000) {
    try {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(amount);
    } catch {
      return money(cents, currency);
    }
  }
  return money(cents, currency);
}

export function fmtDate(value, { withTime = false } = {}) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(String(value).length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' } : {}),
    timeZone: 'UTC',
  }).format(date);
}

export function fmtShort(value) {
  if (!value) return '—';
  const date = new Date(String(value).length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(date);
}

export function relative(value) {
  if (!value) return '';
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return '';
  const diff = timestamp - Date.now();
  const absolute = Math.abs(diff);
  const units = [
    [86400000 * 30, 'month'],
    [86400000 * 7, 'week'],
    [86400000, 'day'],
    [3600000, 'hour'],
    [60000, 'minute'],
  ];
  for (const [ms, unit] of units) {
    if (absolute >= ms) {
      const amount = Math.round(diff / ms);
      return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(amount, unit);
    }
  }
  return 'just now';
}

export function daysUntil(value) {
  if (!value) return null;
  const target = new Date(`${String(value).slice(0, 10)}T00:00:00Z`).getTime();
  const today = new Date();
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((target - start) / 86400000);
}

export function deadlineLabel(value) {
  const days = daysUntil(value);
  if (days === null) return { label: 'No date', tone: 'neutral' };
  if (days < 0) return { label: `${Math.abs(days)}d overdue`, tone: 'danger' };
  if (days === 0) return { label: 'Due today', tone: 'warning' };
  if (days <= 7) return { label: `${days}d left`, tone: 'warning' };
  return { label: `${days}d left`, tone: 'neutral' };
}

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || '·';
}

export function avatar(name, color = '#efe4d2', extra = '') {
  return `<span class="avatar ${extra}" style="background:${esc(color)}20;color:${esc(color)}">${esc(initials(name))}</span>`;
}

const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  bag: '<path d="M6 8h12l1 12H5L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5L5 20"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  layers: '<path d="m12 2 9 5-9 5-9-5 9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1 14h6M9 8h6M17 16h6"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-5 4 3 5-7"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  send: '<path d="m22 2-7 20-4-9-9-4 20-7z"/><path d="M22 2 11 13"/>',
  'image-plus': '<path d="M21 15V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10"/><circle cx="9" cy="9" r="1.5"/><path d="m3 17 5-5 4 4"/><path d="M19 16v6M16 19h6"/>',
  ruler: '<path d="M3 8.5 8.5 3 21 15.5 15.5 21z"/><path d="m7 10 2 2M10 7l2 2M13 4l2 2M4 13l2 2"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  needle: '<path d="M19 3 9 13"/><path d="m14 8 2 2"/><circle cx="6" cy="18" r="3"/><path d="M8.5 15.5 12 12"/>',
  sparkle: '<path d="m12 3 1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3z"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>',
  pin: '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
  thread: '<circle cx="12" cy="12" r="9"/><path d="M8 12c0-2 1.6-4 4-4s4 1.6 4 4-1.6 4-4 4"/><path d="M12 8v8"/>',
};

export function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.sparkle}</svg>`;
}

const chipStyles = {
  active: ['Active', 'success'],
  published: ['Published', 'success'],
  paid: ['Paid', 'success'],
  completed: ['Completed', 'success'],
  on_track: ['On track', 'success'],
  pending: ['Pending', 'warning'],
  draft: ['Draft', 'neutral'],
  planning: ['Planning', 'info'],
  due_soon: ['Due soon', 'warning'],
  at_risk: ['At risk', 'danger'],
  overdue: ['Overdue', 'danger'],
  suspended: ['Suspended', 'danger'],
  cancelled: ['Cancelled', 'neutral'],
  closed: ['Closed', 'neutral'],
  archived: ['Archived', 'neutral'],
  launched: ['Launched', 'success'],
  production: ['In production', 'info'],
  in_use: ['In use', 'info'],
  current: ['Current', 'warning'],
  upcoming: ['Upcoming', 'neutral'],
  rush: ['Rush', 'danger'],
  standard: ['Standard', 'neutral'],
  design_approval: ['Design approval', 'info'],
  fabric_sourcing: ['Fabric sourcing', 'info'],
  pattern_making: ['Pattern making', 'info'],
  fitting: ['Fitting', 'warning'],
  finishing: ['Finishing', 'warning'],
  ready: ['Ready', 'warning'],
  delivered: ['Delivered', 'success'],
  inquiry: ['Inquiry', 'neutral'],
  consultation: ['Consultation', 'info'],
};

export function statusChip(value, overrideLabel) {
        const [label, tone] = chipStyles[value] || [String(value || '').split('_').join(' '), 'neutral'];
  return `<span class="chip chip-${tone}">${esc(overrideLabel || label)}</span>`;
}

export function chip(label, tone = 'neutral') {
  return `<span class="chip chip-${tone}">${esc(label)}</span>`;
}

let toastTimer = 0;
export function toast(message, tone = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const node = document.createElement('div');
  node.className = `toast ${tone}`;
  node.textContent = message;
  root.appendChild(node);
  const timer = setTimeout(() => node.remove(), 4600);
  toastTimer += 1;
  node.dataset.timer = String(timer);
}

export function openModal({
  title,
  description = '',
  body = '',
  submitLabel = 'Save',
  cancelLabel = 'Cancel',
  hideSubmit = false,
  wide = false,
  onSubmit = null,
  onMount = null,
}) {
  const root = document.getElementById('modal-root');
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
      <form novalidate>
        <div class="modal-head">
          <div>
            <h3>${esc(title)}</h3>
            ${description ? `<p>${esc(description)}</p>` : ''}
          </div>
          <button type="button" class="icon-btn bare" data-close aria-label="Close">${icon('close')}</button>
        </div>
        <div class="modal-body">${body}<p class="form-error" data-error hidden></p></div>
        <div class="modal-foot">
          ${hideSubmit ? '' : `<button type="button" class="btn ghost" data-close>${esc(cancelLabel)}</button><button type="submit" class="btn primary" data-submit>${esc(submitLabel)}</button>`}
        </div>
      </form>
    </div>`;
  root.appendChild(overlay);
  document.body.style.overflow = 'hidden';

  const close = () => {
    overlay.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
    const closer = event.target.closest('[data-close]');
    if (closer) close();
  });

  onMount?.(overlay, close);
  const form = overlay.querySelector('form');
  const errorBox = overlay.querySelector('[data-error]');
  const submit = overlay.querySelector('[data-submit]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!onSubmit) return;
    errorBox.hidden = true;
    if (submit) {
      submit.disabled = true;
      submit.dataset.label = submit.textContent;
      submit.textContent = 'Working…';
    }
    try {
      const data = Object.fromEntries(new FormData(form).entries());
      const result = await onSubmit(data, { form, close, overlay });
      if (result !== false) close();
    } catch (error) {
      errorBox.textContent = error.message || 'Something went wrong.';
      errorBox.hidden = false;
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.textContent = submit.dataset.label || submitLabel;
      }
    }
  });
  return { overlay, form, close };
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', tone = 'danger' }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal" style="width:min(450px,100%)">
        <div class="modal-head"><div><h3>${esc(title)}</h3></div></div>
        <div class="modal-body"><p class="muted">${esc(message)}</p></div>
        <div class="modal-foot">
          <button class="btn ghost" data-no>Cancel</button>
          <button class="btn ${tone}" data-yes>${esc(confirmLabel)}</button>
        </div>
      </div>`;
    root.appendChild(overlay);
    document.body.style.overflow = 'hidden';
    const finish = (value) => {
      overlay.remove();
      document.body.style.overflow = '';
      resolve(value);
    };
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) finish(false);
      if (event.target.closest('[data-no]')) finish(false);
      if (event.target.closest('[data-yes]')) finish(true);
    });
  });
}

export function emptyState(title, text, iconName = 'sparkle') {
  return `<div class="empty"><div class="empty-icon">${icon(iconName, 22)}</div><h4>${esc(title)}</h4><p>${esc(text)}</p></div>`;
}

export function kpi({ label, value, hint = '', iconName = 'sparkle', accent = false }) {
  return `<div class="card kpi ${accent ? 'accent' : ''}">
    <div class="kpi-icon">${icon(iconName, 17)}</div>
    <div class="kpi-label">${esc(label)}</div>
    <div class="kpi-value">${esc(value)}</div>
    ${hint ? `<div class="kpi-hint">${esc(hint)}</div>` : ''}
  </div>`;
}

export function progressBar(percent, color) {
  const width = Math.max(0, Math.min(100, Number(percent) || 0));
  return `<div class="progress"><span style="width:${width}%${color ? `;background:${color}` : ''}"></span></div>`;
}

export function delegate(root, selector, eventName, handler) {
  const listener = (event) => {
    const target = event.target.closest(selector);
    if (target && root.contains(target)) handler(event, target);
  };
  root.addEventListener(eventName, listener);
  return () => root.removeEventListener(eventName, listener);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard.', 'success');
  } catch {
    toast('Unable to copy on this browser.', 'error');
  }
}

export function sectionHeader(title, subtitle, actions = '') {
  return `<div class="page-head">
    <div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
    ${actions ? `<div class="page-head-actions">${actions}</div>` : ''}
  </div>`;
}
