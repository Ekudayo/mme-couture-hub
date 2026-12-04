import assert from 'node:assert/strict';
import test from 'node:test';
import { runAutomationCycle } from '../server/lib/engine.js';
import { startTestServer } from './helpers.js';

const futureDate = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

test('multi-tenant platform flows', async (t) => {
  const server = await startTestServer();
  t.after(() => server.close());
  const noor = await server.login('amelie@atelier-noor.com');
  const clara = await server.login('clara@example.com');
  const admin = await server.login('admin@mme.local');

  await t.test('designer dashboard aggregates tenant metrics', async () => {
    const result = await server.request('GET', '/dashboard', { token: noor.token });
    assert.equal(result.status, 200);
    assert.equal(result.data.role, 'designer');
    assert.ok(result.data.kpis.activeOrders >= 2);
    assert.ok(result.data.upcomingMilestones.length >= 1);
  });

  await t.test('order creation generates workflow, payments and a notification', async () => {
    const before = await server.request('GET', '/notifications?unread=1', { token: clara.token });
    const created = await server.request('POST', '/orders', {
      token: noor.token,
      body: { clientId: 'cli_clara', title: 'Pearl rehearsal dinner suit', amountCents: 250000, dueDate: futureDate(45), garmentType: 'Suit' },
    });
    assert.equal(created.status, 201);
    const order = created.data.order;
    assert.equal(order.status, 'inquiry');
    assert.equal(order.milestones.length, 11);
    assert.equal(order.payments.length, 3);
    assert.equal(order.payments.reduce((sum, payment) => sum + payment.amountCents, 0), 250000);
    const after = await server.request('GET', '/notifications?unread=1', { token: clara.token });
    assert.ok(after.data.unreadCount > before.data.unreadCount);

    const advanced = await server.request('POST', `/orders/${order.id}/advance`, { token: noor.token, body: {} });
    assert.equal(advanced.data.order.status, 'consultation');
    const skipped = await server.request('POST', `/orders/${order.id}/advance`, { token: noor.token, body: { stage: 'production' } });
    assert.equal(skipped.status, 409);
  });

  await t.test('customers settle instalments and cannot pay twice', async () => {
    const { data } = await server.request('GET', '/orders/ord_cecilia', { token: clara.token });
    const outstanding = data.order.payments.find((payment) => payment.status !== 'paid');
    const paid = await server.request('POST', `/orders/ord_cecilia/payments/${outstanding.id}/pay`, {
      token: clara.token,
      body: { method: 'card' },
    });
    assert.equal(paid.status, 200);
    assert.ok(paid.data.order.payments.every((payment) => payment.status === 'paid'));
    const repeat = await server.request('POST', `/orders/ord_cecilia/payments/${outstanding.id}/pay`, { token: clara.token, body: {} });
    assert.equal(repeat.status, 409);
  });

  await t.test('realtime messaging stores images, fabric specs and enforces read receipts', async () => {
    const { data } = await server.request('GET', '/clients/cli_clara/conversation', { token: noor.token });
    const conversationId = data.conversation.id;
    const text = await server.request('POST', `/conversations/${conversationId}/messages`, {
      token: noor.token,
      body: { type: 'text', body: 'The toile is ready for a second fitting.' },
    });
    assert.equal(text.status, 201);
    const fabric = await server.request('POST', `/conversations/${conversationId}/messages`, {
      token: noor.token,
      body: {
        type: 'fabric_spec',
        fabricSpec: { fabricName: 'Silk crepe', composition: '100% silk', weightGsm: 120, colorway: 'Pearl', supplier: 'Bucol', quantityMeters: 4, unit: 'meters' },
      },
    });
    assert.equal(fabric.status, 201);
    assert.equal(fabric.data.message.fabricSpec.fabricName, 'Silk crepe');
    const image = await server.request('POST', `/conversations/${conversationId}/messages`, {
      token: clara.token,
      body: { type: 'image', attachments: [{ name: 'ref.png', url: '/media/reference-sketch.svg', type: 'image/svg+xml' }] },
    });
    assert.equal(image.status, 201);
    const empty = await server.request('POST', `/conversations/${conversationId}/messages`, {
      token: clara.token,
      body: { type: 'image', attachments: [] },
    });
    assert.equal(empty.status, 422);
    const adminWrite = await server.request('POST', `/conversations/${conversationId}/messages`, {
      token: admin.token,
      body: { type: 'text', body: 'Admin should not post' },
    });
    assert.equal(adminWrite.status, 403);
    const unread = await server.request('GET', `/conversations/${conversationId}`, { token: clara.token });
    assert.ok(unread.data.conversation.unread >= 2);
    const read = await server.request('POST', `/conversations/${conversationId}/read`, { token: clara.token, body: {} });
    assert.equal(read.data.conversation.unread, 0);
  });

  await t.test('client measurement history and patterns persist', async () => {
    const measurement = await server.request('POST', '/clients/cli_clara/measurements', {
      token: noor.token,
      body: { unit: 'cm', values: { bust: 89, waist: 70, hips: 97, shoulder: 39 }, notes: 'Second fitting corrections' },
    });
    assert.equal(measurement.status, 201);
    assert.equal(measurement.data.client.measurements.length, 3);
    const seeded = await server.request('GET', '/clients/cli_clara', { token: noor.token });
    const latestVersion = Math.max(0, ...seeded.data.client.patterns.map((entry) => entry.version));
    const pattern = await server.request('POST', '/clients/cli_clara/patterns', {
      token: noor.token,
      body: { name: 'Pearl dress', garmentType: 'Cocktail dress', baseSize: 'EU 38', specNotes: 'Bias drape' },
    });
    assert.equal(pattern.status, 201);
    assert.equal(pattern.data.pattern.version, latestVersion + 1, 'version auto-increments from existing patterns');
    const customerWrite = await server.request('POST', '/clients/cli_clara/patterns', {
      token: clara.token,
      body: { name: 'Nope', garmentType: 'Dress' },
    });
    assert.equal(customerWrite.status, 403);
    const detail = await server.request('GET', '/clients/cli_clara', { token: clara.token });
    assert.equal(detail.status, 200);
    assert.ok(detail.data.client.patterns.length >= 3);
    assert.ok(detail.data.fabricLogs.length >= 2);
  });

  await t.test('client file changes are pushed to the atelier and the client', async () => {
    // This used to emit `client:updated` into a conversation room with only
    // `{ clientId }`, so an open client book or client file never refreshed.
    const { io } = server.application;
    const originalTo = io.to;
    const emitted = [];
    io.to = (room) => ({ emit: (event, payload) => emitted.push({ room, event, payload }) });
    try {
      const measurement = await server.request('POST', '/clients/cli_clara/measurements', {
        token: noor.token,
        body: { unit: 'cm', values: { bust: 88, waist: 69, hips: 96 }, notes: 'Realtime fan-out check' },
      });
      assert.equal(measurement.status, 201);
    } finally {
      io.to = originalTo;
    }

    const updates = emitted.filter((entry) => entry.event === 'client:updated');
    assert.deepEqual(
      updates.map((entry) => entry.room).sort(),
      ['designer:dsg_noor', 'user:usr_clara'],
      'the atelier room and the client room must both receive the update',
    );
    for (const update of updates) {
      assert.equal(update.payload.id, 'cli_clara');
      assert.equal(update.payload.email, 'clara@example.com');
      assert.ok(Array.isArray(update.payload.measurements), 'the pushed view must carry the client file itself');
      assert.ok(
        update.payload.measurements.some((entry) => entry.notes === 'Realtime fan-out check'),
        'the pushed client file must include the record that was just saved',
      );
    }
  });

  await t.test('admin approves ateliers and automation cycles are idempotent', async () => {
    const approve = await server.request('POST', '/designers/dsg_lumiere/status', {
      token: admin.token,
      body: { status: 'active', reason: 'Portfolio reviewed' },
    });
    assert.equal(approve.status, 200);
    assert.equal(approve.data.designer.status, 'active');

    const first = runAutomationCycle({ store: server.application.store, notifier: server.application.notifier });
    const second = runAutomationCycle({ store: server.application.store, notifier: server.application.notifier });
    assert.equal(second.notifications, 0, 'a second immediate cycle must not duplicate reminders');
    assert.ok(first.checks > 0);

    const automation = await server.request('GET', '/admin/automation', { token: admin.token });
    assert.ok(automation.data.rules.length >= 6);
    assert.ok(automation.data.lastRun);
  });

  await t.test('collections drive deadline reminders for the atelier and clients', async () => {
    const created = await server.request('POST', '/collections', {
      token: noor.token,
      body: { name: 'Test Capsule', season: 'SS27', deadlineDate: futureDate(5), launchDate: futureDate(30) },
    });
    assert.equal(created.status, 201);
    const run = runAutomationCycle({ store: server.application.store, notifier: server.application.notifier });
    assert.ok(run.notifications >= 1);
    const notifications = await server.request('GET', '/notifications', { token: noor.token });
    assert.ok(notifications.data.notifications.some((notification) => notification.type === 'collection_deadline'));
  });

  await t.test('portfolio publishing is scoped to the owning atelier', async () => {
    const created = await server.request('POST', '/portfolio', {
      token: noor.token,
      body: { title: 'Test look', category: 'Bridal', priceCents: 100000, status: 'published', images: ['/media/portfolio-gown.svg'] },
    });
    assert.equal(created.status, 201);
    const mori = await server.login('kenji@mori-tailoring.com');
    const stolen = await server.request('PATCH', `/portfolio/${created.data.item.id}`, { token: mori.token, body: { title: 'Hijack' } });
    assert.equal(stolen.status, 403);
    const customerList = await server.request('GET', '/portfolio', { token: clara.token });
    assert.ok(customerList.data.items.every((item) => item.designerId === 'dsg_noor' && item.status === 'published'));
  });
});
