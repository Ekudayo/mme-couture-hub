import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import test from 'node:test';
import { config } from '../server/config.js';
import { PASSWORD, startTestServer } from './helpers.js';

test('authentication and role-based access control', async (t) => {
  const server = await startTestServer();
  t.after(() => server.close());

  await t.test('rejects anonymous access to protected APIs', async () => {
    const result = await server.request('GET', '/orders');
    assert.equal(result.status, 401);
  });

  await t.test('rejects invalid credentials without leaking account existence', async () => {
    const wrongPassword = await server.request('POST', '/auth/login', {
      body: { email: 'admin@mme.local', password: 'nope-nope-nope' },
    });
    const unknown = await server.request('POST', '/auth/login', {
      body: { email: 'ghost@example.com', password: PASSWORD },
    });
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrongPassword.data.error.message, unknown.data.error.message);
  });

  await t.test('session refresh resolves the bearer token for the identity routes', async () => {
    const noor = await server.login('amelie@atelier-noor.com');
    const me = await server.request('GET', '/auth/me', { token: noor.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.email, 'amelie@atelier-noor.com');
    assert.equal(me.data.user.passwordHash, undefined);
    assert.equal(me.data.designer.id, 'dsg_noor');
    assert.equal(typeof me.data.unreadNotifications, 'number');

    const anonymous = await server.request('GET', '/auth/me');
    assert.equal(anonymous.status, 401);
    const tampered = await server.request('GET', '/auth/me', { token: `${noor.token}x` });
    assert.equal(tampered.status, 401);

    const expired = jwt.sign({ sub: 'usr_admin', role: 'admin' }, config.jwtSecret, { expiresIn: -60 });
    const stale = await server.request('GET', '/auth/me', { token: expired });
    assert.equal(stale.status, 401);
    assert.match(stale.data.error.message, /Authentication required/);

    // A signature that is valid but belongs to a user the store no longer has
    // must say so, not pretend the token was never sent.
    const orphan = jwt.sign({ sub: 'usr_gone', role: 'customer' }, config.jwtSecret);
    const ghost = await server.request('GET', '/auth/me', { token: orphan });
    assert.equal(ghost.status, 401);
    assert.match(ghost.data.error.message, /no longer valid/);
  });

  await t.test('profile updates and password changes apply to the signed-in account', async () => {
    const registration = await server.request('POST', '/auth/register', {
      body: {
        role: 'designer',
        name: 'Profile Tester',
        email: 'profile-tester@example.com',
        password: PASSWORD,
        atelierName: 'Profile Atelier',
      },
    });
    assert.equal(registration.status, 201);
    const { token } = registration.data;

    const anonymous = await server.request('PATCH', '/auth/profile', { body: { name: 'Anonymous Edit' } });
    assert.equal(anonymous.status, 401);

    const updated = await server.request('PATCH', '/auth/profile', {
      token,
      body: { name: 'Profile Tester Jr', phone: '+1 555 0100', title: 'Atelier Director' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.user.name, 'Profile Tester Jr');
    assert.equal(updated.data.user.phone, '+1 555 0100');
    assert.equal(updated.data.user.passwordHash, undefined);

    const me = await server.request('GET', '/auth/me', { token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.name, 'Profile Tester Jr');

    const wrongCurrent = await server.request('PATCH', '/auth/profile', {
      token,
      body: { currentPassword: 'not-the-password', newPassword: 'N3wPassword!45' },
    });
    assert.equal(wrongCurrent.status, 422);

    const changed = await server.request('PATCH', '/auth/profile', {
      token,
      body: { currentPassword: PASSWORD, newPassword: 'N3wPassword!45' },
    });
    assert.equal(changed.status, 200);
    assert.ok(changed.data.token, 'a password change must mint a replacement token');

    // The old session is revoked; the replacement token keeps this tab signed in.
    const revoked = await server.request('GET', '/auth/me', { token });
    assert.equal(revoked.status, 401);
    assert.match(revoked.data.error.message, /no longer valid/);
    const rotated = await server.request('GET', '/auth/me', { token: changed.data.token });
    assert.equal(rotated.status, 200);

    const staleLogin = await server.request('POST', '/auth/login', {
      body: { email: 'profile-tester@example.com', password: PASSWORD },
    });
    assert.equal(staleLogin.status, 401);
    const freshLogin = await server.request('POST', '/auth/login', {
      body: { email: 'profile-tester@example.com', password: 'N3wPassword!45' },
    });
    assert.equal(freshLogin.status, 200);
    assert.equal(freshLogin.data.user.name, 'Profile Tester Jr');

    // Passwords are stored trimmed, so a password pasted with stray whitespace
    // must still sign in — this is the "my password is right but rejected" trap.
    const paddedLogin = await server.request('POST', '/auth/login', {
      body: { email: 'profile-tester@example.com', password: '  N3wPassword!45\n' },
    });
    assert.equal(paddedLogin.status, 200);
    assert.equal(paddedLogin.data.user.id, freshLogin.data.user.id);
  });

  await t.test('designer sessions only expose their own tenant', async () => {
    const noor = await server.login('amelie@atelier-noor.com');
    assert.equal(noor.designer?.atelierName, 'Atelier Noor');
    const moriOrder = await server.request('GET', '/orders/ord_charcoal', { token: noor.token });
    assert.equal(moriOrder.status, 403);
    const clients = await server.request('GET', '/clients', { token: noor.token });
    assert.equal(clients.status, 200);
    assert.ok(clients.data.clients.every((client) => client.designerId === 'dsg_noor'));
  });

  await t.test('customers can only read their own orders', async () => {
    const clara = await server.login('clara@example.com');
    const own = await server.request('GET', '/orders/ord_cecilia', { token: clara.token });
    assert.equal(own.status, 200);
    const other = await server.request('GET', '/orders/ord_charcoal', { token: clara.token });
    assert.equal(other.status, 403);
    const advance = await server.request('POST', '/orders/ord_cecilia/advance', { token: clara.token, body: {} });
    assert.equal(advance.status, 403);
  });

  await t.test('admin endpoints are reserved for administrators', async () => {
    const noor = await server.login('amelie@atelier-noor.com');
    const forbidden = await server.request('GET', '/admin/analytics', { token: noor.token });
    assert.equal(forbidden.status, 403);
    const admin = await server.login('admin@mme.local');
    const allowed = await server.request('GET', '/admin/analytics', { token: admin.token });
    assert.equal(allowed.status, 200);
    assert.ok(allowed.data.topDesigners.length >= 3);
  });

  await t.test('new designers register as pending and are blocked from trading', async () => {
    const registration = await server.request('POST', '/auth/register', {
      body: {
        role: 'designer',
        name: 'Test Atelier Owner',
        email: 'owner@test-atelier.example',
        password: PASSWORD,
        atelierName: 'Test Atelier',
      },
    });
    assert.equal(registration.status, 201);
    assert.equal(registration.data.designer.status, 'pending');
    assert.ok(registration.data.designer.inviteCode);
    const order = await server.request('POST', '/orders', {
      token: registration.data.token,
      body: {
        clientId: 'cli_clara',
        title: 'Wedding gown',
        amountCents: 100000,
        dueDate: new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10),
      },
    });
    assert.equal(order.status, 403);
  });

  await t.test('client registration requires a valid atelier invite code', async () => {
    const bad = await server.request('POST', '/auth/register', {
      body: { role: 'customer', name: 'New Client', email: 'newclient@example.com', password: PASSWORD, inviteCode: 'WRONG-CODE' },
    });
    assert.equal(bad.status, 404);
    const good = await server.request('POST', '/auth/register', {
      body: { role: 'customer', name: 'New Client', email: 'newclient@example.com', password: PASSWORD, inviteCode: 'NOOR-2026' },
    });
    assert.equal(good.status, 201);
    assert.equal(good.data.client.designerId, 'dsg_noor');
  });

  await t.test('duplicate email registration is rejected', async () => {
    const result = await server.request('POST', '/auth/register', {
      body: { role: 'customer', name: 'Clara Again', email: 'clara@example.com', password: PASSWORD, inviteCode: 'NOOR-2026' },
    });
    assert.equal(result.status, 409);
  });

  await t.test('password reset issues a single-use link and revokes existing sessions', async () => {
    const before = await server.login('nadia@example.com');

    const unknown = await server.request('POST', '/auth/forgot-password', { body: { email: 'ghost@example.com' } });
    const known = await server.request('POST', '/auth/forgot-password', { body: { email: 'nadia@example.com' } });
    assert.equal(unknown.status, 202);
    assert.equal(known.status, 202);
    // Identical wording either way: a probe cannot tell whether the account exists.
    assert.equal(unknown.data.message, known.data.message);
    assert.equal(unknown.data.resetToken, undefined);
    assert.ok(known.data.resetToken);
    assert.match(known.data.resetPath, /^#\/reset\?token=/);

    const weak = await server.request('POST', '/auth/reset-password', {
      body: { token: known.data.resetToken, password: 'short' },
    });
    assert.equal(weak.status, 422);

    const bogus = await server.request('POST', '/auth/reset-password', {
      body: { token: 'x'.repeat(43), password: 'N3wPassw0rd!' },
    });
    assert.equal(bogus.status, 400);

    // Neither rejection above burned the link: the same token still works.
    const reset = await server.request('POST', '/auth/reset-password', {
      body: { token: known.data.resetToken, password: 'N3wPassw0rd!' },
    });
    assert.equal(reset.status, 200);
    assert.equal(reset.data.user.id, before.user.id);
    assert.ok(reset.data.token);
    assert.equal(reset.data.user.passwordHash, undefined);

    const reused = await server.request('POST', '/auth/reset-password', {
      body: { token: known.data.resetToken, password: 'An0therPass!' },
    });
    assert.equal(reused.status, 400);

    // Every session issued before the reset is dead…
    const revoked = await server.request('GET', '/auth/me', { token: before.token });
    assert.equal(revoked.status, 401);
    assert.match(revoked.data.error.message, /no longer valid/);
    // …while the token minted by the reset works.
    const live = await server.request('GET', '/auth/me', { token: reset.data.token });
    assert.equal(live.status, 200);

    const oldPassword = await server.request('POST', '/auth/login', {
      body: { email: 'nadia@example.com', password: PASSWORD },
    });
    assert.equal(oldPassword.status, 401);
    const newPassword = await server.request('POST', '/auth/login', {
      body: { email: 'nadia@example.com', password: 'N3wPassw0rd!' },
    });
    assert.equal(newPassword.status, 200);
  });

  await t.test('password reset emails the link when a transport is configured', async (sub) => {
    const sent = [];
    const mailer = {
      enabled: true,
      from: 'Atelier Hub <no-reply@mme.local>',
      async send(message) {
        sent.push(message);
      },
    };
    const mailing = await startTestServer({ mailer });
    sub.after(() => mailing.close());

    const result = await mailing.request('POST', '/auth/forgot-password', { body: { email: 'yuki@example.com' } });
    assert.equal(result.status, 202);
    assert.equal(result.data.resetToken, undefined, 'a real transport must not return the token to the caller');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'yuki@example.com');
    assert.match(sent[0].subject, /reset/i);
    assert.match(sent[0].text, /30 minutes/);

    const link = sent[0].text.match(/#\/reset\?token=([A-Za-z0-9_-]+)/);
    assert.ok(link, 'the email must carry the reset link');

    const reset = await mailing.request('POST', '/auth/reset-password', {
      body: { token: link[1], password: 'N3wPassw0rd!' },
    });
    assert.equal(reset.status, 200);
  });

  await t.test('production without a mail transport refuses instead of pretending', async (sub) => {
    const mailer = {
      enabled: false,
      async send() {
        throw new Error('must not be called without a transport');
      },
    };
    const isolated = await startTestServer({ mailer });
    sub.after(() => isolated.close());

    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const known = await isolated.request('POST', '/auth/forgot-password', { body: { email: 'clara@example.com' } });
      assert.equal(known.status, 503);
      assert.match(known.data.error.message, /not configured/i);
      assert.equal(known.data.resetToken, undefined);

      // Unknown emails still get the neutral answer, so nothing leaks.
      const unknown = await isolated.request('POST', '/auth/forgot-password', { body: { email: 'ghost@example.com' } });
      assert.equal(unknown.status, 202);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  await t.test('a password change demands the current password', async () => {
    // Half a request used to answer 200 and silently change nothing.
    const registration = await server.request('POST', '/auth/register', {
      body: {
        role: 'designer',
        name: 'Credential Keeper',
        email: 'credential-keeper@example.com',
        password: PASSWORD,
        atelierName: 'Credential Atelier',
      },
    });
    assert.equal(registration.status, 201);
    const { token } = registration.data;

    const halfRequest = await server.request('PATCH', '/auth/profile', {
      token,
      body: { newPassword: 'HalvesOnly!23' },
    });
    assert.equal(halfRequest.status, 422);
    assert.match(halfRequest.data.error.message, /currentPassword/);

    const currentOnly = await server.request('PATCH', '/auth/profile', {
      token,
      body: { currentPassword: PASSWORD },
    });
    assert.equal(currentOnly.status, 422);
    assert.match(currentOnly.data.error.message, /newPassword/);

    // Nothing was applied: the old password still signs in, the offered one does not.
    const stillWorks = await server.request('POST', '/auth/login', {
      body: { email: 'credential-keeper@example.com', password: PASSWORD },
    });
    assert.equal(stillWorks.status, 200);
    const neverApplied = await server.request('POST', '/auth/login', {
      body: { email: 'credential-keeper@example.com', password: 'HalvesOnly!23' },
    });
    assert.equal(neverApplied.status, 401);
  });

  await t.test('clearing an optional profile field saves instead of failing', async () => {
    const clara = await server.login('clara@example.com');
    // Whitespace-only used to reach `str()` and answer 422 "phone must be at
    // least 1 characters", leaving the old number in place.
    const cleared = await server.request('PATCH', '/auth/profile', {
      token: clara.token,
      body: { phone: '   ' },
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.data.user.phone, '');

    const saved = await server.request('PATCH', '/auth/profile', {
      token: clara.token,
      body: { phone: '+33 6 55 44 33 22' },
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.user.phone, '+33 6 55 44 33 22');
  });

  await t.test('a customer profile edit reaches the atelier client book', async () => {
    const clara = await server.login('clara@example.com');
    const renamed = await server.request('PATCH', '/auth/profile', {
      token: clara.token,
      body: { name: 'Clara Beaumont-Noor', phone: '+33 6 55 44 33 22' },
    });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.data.user.name, 'Clara Beaumont-Noor');

    // The client book renders the `clients` row, which used to keep the values
    // captured at registration.
    const noor = await server.login('amelie@atelier-noor.com');
    const clients = await server.request('GET', '/clients', { token: noor.token });
    const row = clients.data.clients.find((client) => client.id === 'cli_clara');
    assert.equal(row.name, 'Clara Beaumont-Noor');
    assert.equal(row.phone, '+33 6 55 44 33 22');
  });

  await t.test('repeated sign-in and reset requests are throttled', async () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const failure = await server.request('POST', '/auth/login', {
        body: { email: 'throttle-probe@example.com', password: `wrong-${attempt}` },
      });
      assert.equal(failure.status, 401);
    }
    const locked = await server.request('POST', '/auth/login', {
      body: { email: 'throttle-probe@example.com', password: PASSWORD },
    });
    assert.equal(locked.status, 429);
    assert.match(locked.data.error.message, /Too many sign-in attempts/);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const requested = await server.request('POST', '/auth/forgot-password', {
        body: { email: 'reset-probe@example.com' },
      });
      assert.equal(requested.status, 202);
    }
    const blocked = await server.request('POST', '/auth/forgot-password', {
      body: { email: 'reset-probe@example.com' },
    });
    assert.equal(blocked.status, 429);
    assert.match(blocked.data.error.message, /Too many reset requests/);
  });
});
