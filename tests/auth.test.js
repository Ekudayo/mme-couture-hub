import assert from 'node:assert/strict';
import test from 'node:test';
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
});
