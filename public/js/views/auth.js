import { api, setSession } from '../api.js';
import { esc, icon, toast } from '../ui.js';

const demoAccounts = [
  { label: 'Platform admin', email: 'admin@mme.local' },
  { label: 'Atelier Noor', email: 'amelie@atelier-noor.com' },
  { label: 'Client · Clara', email: 'clara@example.com' },
];

export function renderAuth(root, { onAuthenticated, resetToken = null } = {}) {
  const view = {
    tab: resetToken ? 'reset' : 'login',
    role: 'customer',
    busy: false,
    resetToken,
    notice: null,
  };
  root.innerHTML = '';
  const shell = document.createElement('div');
  shell.className = 'auth-shell';
  root.appendChild(shell);

  const copyByTab = {
    login: { title: 'Enter the atelier', lede: 'Sign in to your dashboard, orders and client conversations.' },
    register: { title: 'Open a new account', lede: 'Join as an atelier or as a private client with your invite code.' },
    forgot: {
      title: 'Reset your password',
      lede: 'Enter the email on your account and we will issue a single-use link that expires in 30 minutes.',
    },
    reset: {
      title: 'Choose a new password',
      lede: 'Single-use link, valid for 30 minutes. Saving the new password signs you in and ends every other session.',
    },
  };
  const notesByTab = {
    login: 'Sessions last 12 hours. Atelier access is scoped to your own house.',
    register: 'By joining you agree to keep client measurements and pattern data confidential.',
    forgot: 'For privacy we never reveal whether an email is registered.',
    reset: 'A reset ends every other signed-in device for this account.',
  };
  const submitLabels = { login: 'Sign in', register: 'Create my account', forgot: 'Send reset link', reset: 'Save password' };

  const draw = () => {
    const copy = copyByTab[view.tab];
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
          <h2>${copy.title}</h2>
          <p>${copy.lede}</p>
          ${
            view.tab === 'login' || view.tab === 'register'
              ? `<div class="tabs">
            <button type="button" class="tab ${view.tab === 'login' ? 'active' : ''}" data-tab="login">Sign in</button>
            <button type="button" class="tab ${view.tab === 'register' ? 'active' : ''}" data-tab="register">Create account</button>
          </div>`
              : ''
          }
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
            ${
              view.tab === 'reset'
                ? ''
                : `<div class="field">
              <label for="email">Email address</label>
              <input id="email" name="email" type="email" autocomplete="email" placeholder="you@atelier.com" required />
            </div>`
            }
            ${
              view.tab === 'forgot'
                ? ''
                : `<div class="field">
              <label for="password">${view.tab === 'reset' ? 'New password' : 'Password'}</label>
              <input id="password" name="password" type="password" autocomplete="${view.tab === 'login' ? 'current-password' : 'new-password'}" placeholder="••••••••" required />
              ${view.tab === 'register' || view.tab === 'reset' ? '<span class="hint">Minimum 8 characters.</span>' : ''}
            </div>`
            }
            ${
              view.tab === 'reset'
                ? `<div class="field">
              <label for="confirm">Confirm new password</label>
              <input id="confirm" name="confirm" type="password" autocomplete="new-password" placeholder="••••••••" required />
            </div>`
                : ''
            }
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
            ${
              view.notice
                ? `<div class="banner info">
              <span>${esc(view.notice.message)}</span>
              ${
                view.notice.resetPath
                  ? `<a href="${esc(view.notice.resetPath)}">Open the reset link</a> <span class="hint">(demo mode — no email provider is configured)</span>`
                  : ''
              }
            </div>`
                : ''
            }
            <p class="form-error" data-error hidden></p>
            <button type="submit" class="btn primary block" data-submit>${submitLabels[view.tab]}</button>
          </form>
          <p class="auth-note">${notesByTab[view.tab]}</p>
          <p class="auth-switch">
            ${
              view.tab === 'login'
                ? 'No account yet? <button type="button" data-switch>Create one</button> · <button type="button" data-forgot>Forgot password?</button>'
                : view.tab === 'register'
                  ? 'Already working with us? <button type="button" data-switch>Sign in</button>'
                  : view.tab === 'forgot'
                    ? 'Remembered it? <button type="button" data-tab="login">Sign in</button>'
                    : 'Need a fresh link? <button type="button" data-forgot>Request another</button>'
            }
          </p>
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
        view.notice = null;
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
    shell.querySelector('[data-forgot]')?.addEventListener('click', () => {
      view.tab = 'forgot';
      view.notice = null;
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
        } else if (view.tab === 'forgot') {
          const payload = await api.post('/auth/forgot-password', { email: data.email });
          view.notice = { message: payload.message, resetPath: payload.resetPath || null };
          view.busy = false;
          draw();
          return;
        } else if (view.tab === 'reset') {
          if (!view.resetToken) {
            throw new Error('This reset link is missing its token. Request a new one.');
          }
          if (String(data.password) !== String(data.confirm)) {
            throw new Error('The two passwords do not match.');
          }
          const payload = await api.post('/auth/reset-password', { token: view.resetToken, password: data.password });
          setSession(payload);
          toast('Password updated. You are signed in.', 'success');
          onAuthenticated();
          return;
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
