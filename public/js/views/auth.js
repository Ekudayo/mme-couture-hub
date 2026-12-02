import { api, setSession } from '../api.js';
import { esc, icon, toast } from '../ui.js';

const demoAccounts = [
  { label: 'Platform admin', email: 'admin@mme.local' },
  { label: 'Atelier Noor', email: 'amelie@atelier-noor.com' },
  { label: 'Client · Clara', email: 'clara@example.com' },
];

export function renderAuth(root, { onAuthenticated }) {
  const view = { tab: 'login', role: 'customer', busy: false };
  root.innerHTML = '';
  const shell = document.createElement('div');
  shell.className = 'auth-shell';
  root.appendChild(shell);

  const draw = () => {
    shell.innerHTML = `
      <section class="auth-hero">
        <div>
          <span class="arena-tag">${icon('sparkle', 13)} Multi-tenant atelier platform</span>
          <h1>MME<br>COUTURE<span>Hub</span></h1>
          <p class="lede">The operating system for independent ateliers and the clients who commission them. Portfolio, bespoke measurements, realtime conversation and a workflow guide that never lets a delivery date slip.</p>
          <div class="auth-features">
            <div class="auth-feature">${icon('chat', 16)}<span>Realtime studio messaging with reference images and structured fabric logs.</span></div>
            <div class="auth-feature">${icon('ruler', 16)}<span>Persistent body measurement history and versioned bespoke patterns.</span></div>
            <div class="auth-feature">${icon('clock', 16)}<span>Automated milestones, payment schedules and collection deadlines.</span></div>
            <div class="auth-feature">${icon('shield', 16)}<span>Master oversight across every atelier, order and escalation.</span></div>
          </div>
        </div>
        <div class="demo-box">
          <span class="tiny">Explore the demo</span>
          <div class="demo-chips">
            ${demoAccounts.map((account) => `<button type="button" class="demo-chip" data-demo="${esc(account.email)}">${esc(account.label)}</button>`).join('')}
          </div>
          <p class="tiny" style="margin-top:10px;letter-spacing:.04em;color:rgba(246,239,228,.42);text-transform:none">Password for every demo account: Passw0rd!23</p>
        </div>
      </section>
      <section class="auth-panel">
        <div class="auth-card">
          <h2>${view.tab === 'login' ? 'Enter the atelier' : 'Open a new account'}</h2>
          <p>${view.tab === 'login' ? 'Sign in to your dashboard, orders and client conversations.' : 'Join as an atelier or as a private client with your invite code.'}</p>
          <div class="tabs">
            <button type="button" class="tab ${view.tab === 'login' ? 'active' : ''}" data-tab="login">Sign in</button>
            <button type="button" class="tab ${view.tab === 'register' ? 'active' : ''}" data-tab="register">Create account</button>
          </div>
          <form id="auth-form" novalidate>
            ${
              view.tab === 'register'
                ? `<div class="field">
                    <span class="field-label">I am joining as</span>
                    <div class="row" style="gap:8px">
                      <button type="button" class="btn small ${view.role === 'customer' ? 'primary' : ''}" data-role="customer">Private client</button>
                      <button type="button" class="btn small ${view.role === 'designer' ? 'primary' : ''}" data-role="designer">Fashion designer</button>
                    </div>
                  </div>
                  <div class="field">
                    <label for="name">Full name</label>
                    <input id="name" name="name" type="text" autocomplete="name" placeholder="Clara Beaumont" required />
                  </div>`
                : ''
            }
            <div class="field">
              <label for="email">Email address</label>
              <input id="email" name="email" type="email" autocomplete="email" placeholder="you@atelier.com" required />
            </div>
            <div class="field">
              <label for="password">Password</label>
              <input id="password" name="password" type="password" autocomplete="${view.tab === 'login' ? 'current-password' : 'new-password'}" placeholder="••••••••" required />
              ${view.tab === 'register' ? '<span class="hint">Minimum 8 characters.</span>' : ''}
            </div>
            ${
              view.tab === 'register' && view.role === 'designer'
                ? `<div class="field">
                    <label for="atelierName">Atelier name</label>
                    <input id="atelierName" name="atelierName" type="text" placeholder="Atelier Noor" required />
                  </div>
                  <div class="form-grid">
                    <div class="field">
                      <label for="location">City</label>
                      <input id="location" name="location" type="text" placeholder="Paris, France" />
                    </div>
                    <div class="field">
                      <label for="specialties">Specialties</label>
                      <input id="specialties" name="specialties" type="text" placeholder="Bridal, Corsetry" />
                    </div>
                  </div>
                  <div class="field">
                    <label for="tagline">Tagline</label>
                    <input id="tagline" name="tagline" type="text" placeholder="Architectural bridal & eveningwear" />
                  </div>
                  <p class="hint">New ateliers are reviewed by the platform administrator before trading access is granted. You can prepare your portfolio immediately.</p>`
                : ''
            }
            ${
              view.tab === 'register' && view.role === 'customer'
                ? `<div class="field">
                    <label for="inviteCode">Atelier invite code</label>
                    <input id="inviteCode" name="inviteCode" type="text" placeholder="NOOR-2026" required style="text-transform:uppercase" />
                    <span class="hint">Demo invite codes: NOOR-2026 (Atelier Noor) · MORI-2026 (Mori Tailoring).</span>
                  </div>
                  <div class="field">
                    <label for="phone">Phone (optional)</label>
                    <input id="phone" name="phone" type="text" placeholder="+33 7 00 00 00 00" />
                  </div>`
                : ''
            }
            <p class="form-error" data-error hidden></p>
            <button type="submit" class="btn primary block" data-submit>${view.tab === 'login' ? 'Sign in' : 'Create my account'}</button>
          </form>
          <p class="auth-note">${view.tab === 'login' ? 'Sessions last 12 hours. Atelier access is scoped to your own house.' : 'By joining you agree to keep client measurements and pattern data confidential.'}</p>
          <p class="auth-switch">${view.tab === 'login' ? 'No account yet?' : 'Already working with us?'} <button type="button" data-switch>${view.tab === 'login' ? 'Create one' : 'Sign in'}</button></p>
        </div>
      </section>`;
    bind();
  };

  const bind = () => {
    const form = shell.querySelector('#auth-form');
    const errorBox = shell.querySelector('[data-error]');
    const submit = shell.querySelector('[data-submit]');
    shell.querySelectorAll('[data-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        view.tab = button.dataset.tab;
        draw();
      });
    });
    shell.querySelectorAll('[data-role]').forEach((button) => {
      button.addEventListener('click', () => {
        view.role = button.dataset.role;
        draw();
      });
    });
    shell.querySelector('[data-switch]')?.addEventListener('click', () => {
      view.tab = view.tab === 'login' ? 'register' : 'login';
      draw();
    });
    shell.querySelectorAll('[data-demo]').forEach((button) => {
      button.addEventListener('click', () => {
        view.tab = 'login';
        draw();
        const email = shell.querySelector('#email');
        const password = shell.querySelector('#password');
        email.value = button.dataset.demo;
        password.value = 'Passw0rd!23';
        email.focus();
      });
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorBox.hidden = true;
      if (view.busy) return;
      view.busy = true;
      submit.disabled = true;
      const original = submit.textContent;
      submit.textContent = 'Opening the atelier…';
      const data = Object.fromEntries(new FormData(form).entries());
      try {
        if (view.tab === 'login') {
          const payload = await api.post('/auth/login', { email: data.email, password: data.password });
          setSession(payload);
          toast(`Welcome back, ${payload.user.name.split(' ')[0]}.`, 'success');
          onAuthenticated();
        } else {
          const body = {
            role: view.role,
            name: data.name,
            email: data.email,
            password: data.password,
          };
          if (view.role === 'designer') {
            body.atelierName = data.atelierName;
            body.location = data.location;
            body.tagline = data.tagline;
            body.specialties = String(data.specialties || '')
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean);
          } else {
            body.inviteCode = data.inviteCode;
            body.phone = data.phone;
          }
          const payload = await api.post('/auth/register', body);
          setSession(payload);
          toast(
            view.role === 'designer'
              ? 'Atelier created. Prepare your portfolio while the platform reviews your application.'
              : 'Your client profile is ready. Start the conversation with your atelier.',
            'success',
          );
          onAuthenticated();
        }
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
        view.busy = false;
        submit.disabled = false;
        submit.textContent = original;
      }
    });
  };

  draw();
}
