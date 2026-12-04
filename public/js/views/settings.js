import { api, setSession } from '../api.js';
import { copyText, esc, icon, openModal, toast } from '../ui.js';

export async function renderSettings(root, ctx) {
  const user = ctx.session.user;
  const designer = ctx.session.designer;
  const isDesigner = ctx.role === 'designer';

  root.innerHTML = `
    <div class="page-head">
      <div><h2>Settings</h2><p>${esc(user.email)} · ${esc(user.role)} account</p></div>
    </div>
    <div class="split">
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Account details</h3><p>How your name appears across the platform</p></div></div>
          <div class="card-body">
            <form data-account>
              <div class="form-grid">
                <div class="field"><label>Full name</label><input name="name" type="text" value="${esc(user.name)}" required /></div>
                <div class="field"><label>Email (fixed)</label><input type="text" value="${esc(user.email)}" disabled /></div>
                <div class="field"><label>Phone</label><input name="phone" type="text" value="${esc(user.phone || '')}" /></div>
                <div class="field"><label>Title</label><input name="title" type="text" value="${esc(user.title || '')}" placeholder="Atelier Director" /></div>
              </div>
              <p class="form-error" data-error hidden></p>
              <button class="btn primary" type="submit" style="margin-top:14px">Save account</button>
            </form>
          </div>
        </div>

        ${isDesigner ? atelierSection(designer) : ''}

        <div class="card">
          <div class="card-head"><div><h3>Security</h3><p>Rotate your password regularly</p></div></div>
          <div class="card-body">
            <form data-password>
              <div class="form-grid">
                <div class="field"><label>Current password</label><input name="currentPassword" type="password" autocomplete="current-password" required /></div>
                <div class="field"><label>New password</label><input name="newPassword" type="password" autocomplete="new-password" minlength="8" required /></div>
              </div>
              <p class="form-error" data-error hidden></p>
              <button class="btn primary" type="submit" style="margin-top:14px">Update password</button>
            </form>
          </div>
        </div>
      </div>

      <div class="stack">
        ${
          isDesigner
            ? `<div class="card">
                <div class="card-head"><div><h3>Atelier invite code</h3><p>Clients join your tenant with this code</p></div></div>
                <div class="card-body">
                  <div class="banner info">${icon('users', 16)}<div class="grow">
                    <strong class="mono" style="font-size:18px;letter-spacing:.08em">${esc(designer?.inviteCode || '—')}</strong>
                    <div class="small">Share this with a new client. They register with it and land directly in your client book.</div>
                  </div></div>
                  <div class="row" style="margin-top:12px;gap:8px">
                    <button class="btn small ghost" data-copy="${esc(designer?.inviteCode || '')}">${icon('copy', 13)} Copy code</button>
                    <button class="btn small ghost" data-action="rotate">${icon('sparkle', 13)} Rotate code</button>
                  </div>
                  <p class="hint" style="margin-top:10px">Rotating invalidates the old code immediately. Existing clients are unaffected.</p>
                </div>
              </div>`
            : ctx.role === 'customer'
              ? `<div class="card">
                  <div class="card-head"><div><h3>Your atelier</h3><p>${esc(designer?.atelierName || 'Atelier')}</p></div></div>
                  <div class="card-body">
                    <p class="small muted">${esc(designer?.tagline || '')}</p>
                    <div class="mini-stat"><span>Location</span><strong style="font-size:13px;font-family:var(--sans)">${esc(designer?.location || '—')}</strong></div>
                    <div class="mini-stat"><span>Rating</span><strong>${designer?.rating ? `★ ${designer.rating}` : '—'}</strong></div>
                    <a class="btn small ghost block" href="#/messages" style="margin-top:12px">${icon('chat', 13)} Message your atelier</a>
                  </div>
                </div>`
              : `<div class="card">
                  <div class="card-head"><div><h3>Master control</h3><p>Platform administration</p></div></div>
                  <div class="card-body">
                    <p class="small muted">Your account oversees every atelier, order and automation run. Designer and client data is scoped by tenant; your access is intentionally cross-tenant for oversight.</p>
                    <div class="row" style="gap:7px;margin-top:12px">
                      <a class="btn small ghost" href="#/analytics">${icon('chart', 13)} Analytics</a>
                      <a class="btn small ghost" href="#/designers">${icon('shield', 13)} Ateliers</a>
                    </div>
                  </div>
                </div>`
        }

        <div class="card flat" style="background:#fbf6ee">
          <div class="card-head"><div><h3>Data & privacy</h3><p>How records are scoped</p></div></div>
          <div class="card-body">
            <ul class="guide-list">
              <li>Measurements and pattern data belong to the atelier tenant and the named client.</li>
              <li>Conversations are visible only to the atelier, the client and platform administrators.</li>
              <li>Notifications are private to each user; automation never broadcasts sensitive detail.</li>
              <li>Uploads are restricted to verified image types and size limits.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>`;

  const accountForm = root.querySelector('[data-account]');
  accountForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorBox = accountForm.querySelector('[data-error]');
    errorBox.hidden = true;
    const data = Object.fromEntries(new FormData(accountForm).entries());
    try {
      await api.patch('/auth/profile', { name: data.name, phone: data.phone, title: data.title });
      toast('Account updated.', 'success');
      await ctx.refreshSession();
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    }
  });

  const passwordForm = root.querySelector('[data-password]');
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorBox = passwordForm.querySelector('[data-error]');
    errorBox.hidden = true;
    const data = Object.fromEntries(new FormData(passwordForm).entries());
    try {
      const payload = await api.patch('/auth/profile', data);
      // Changing the password revokes every existing session server-side, so
      // store the freshly issued token before the next request runs.
      setSession(payload);
      toast('Password updated.', 'success');
      passwordForm.reset();
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    }
  });

  if (isDesigner) {
    const atelierForm = root.querySelector('[data-atelier]');
    atelierForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const errorBox = atelierForm.querySelector('[data-error]');
      errorBox.hidden = true;
      const data = Object.fromEntries(new FormData(atelierForm).entries());
      try {
        await api.patch('/designers/me', {
          atelierName: data.atelierName,
          tagline: data.tagline,
          bio: data.bio,
          location: data.location,
          website: data.website,
          coverColor: data.coverColor,
          specialties: String(data.specialties || '')
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean),
        });
        toast('Atelier profile updated.', 'success');
        await ctx.refreshSession();
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
      }
    });

    root.querySelector('[data-copy]')?.addEventListener('click', () => copyText(root.querySelector('[data-copy]').dataset.copy));
    root.querySelector('[data-action="rotate"]')?.addEventListener('click', async () => {
      openModal({
        title: 'Rotate the invite code?',
        description: 'The existing code stops working immediately.',
        submitLabel: 'Rotate code',
        body: '<p class="small muted">Existing client accounts and conversations are not affected. Share the new code only with clients you want to join.</p>',
        onSubmit: async () => {
          const result = await api.post('/designers/me/rotate-invite');
          toast(`New invite code: ${result.inviteCode}`, 'success');
          await ctx.refreshSession();
        },
      });
    });
  }
}

function atelierSection(designer) {
  return `<div class="card">
    <div class="card-head"><div><h3>Atelier profile</h3><p>Shown in the marketplace directory and to your clients</p></div></div>
    <div class="card-body">
      <form data-atelier>
        <div class="form-grid">
          <div class="field"><label>Atelier name</label><input name="atelierName" type="text" value="${esc(designer?.atelierName || '')}" required /></div>
          <div class="field"><label>Location</label><input name="location" type="text" value="${esc(designer?.location || '')}" placeholder="Paris, France" /></div>
          <div class="field full"><label>Tagline</label><input name="tagline" type="text" value="${esc(designer?.tagline || '')}" /></div>
          <div class="field full"><label>Biography</label><textarea name="bio" style="min-height:120px">${esc(designer?.bio || '')}</textarea></div>
          <div class="field"><label>Specialties (comma separated)</label><input name="specialties" type="text" value="${esc((designer?.specialties || []).join(', '))}" /></div>
          <div class="field"><label>Website</label><input name="website" type="text" value="${esc(designer?.website || '')}" placeholder="https://" /></div>
          <div class="field"><label>Cover colour</label><input name="coverColor" type="color" value="${esc(designer?.coverColor || '#7b1e2b')}" /></div>
        </div>
        <p class="form-error" data-error hidden></p>
        <button class="btn primary" type="submit" style="margin-top:14px">Save atelier profile</button>
      </form>
    </div>
  </div>`;
}
