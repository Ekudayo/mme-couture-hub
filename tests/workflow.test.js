import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPayments,
  decorateOrder,
  ORDER_STAGES,
  planMilestones,
  progressFor,
  rescheduleMilestones,
  transitionCheck,
} from '../server/lib/workflow.js';

const mkOrder = (overrides = {}) => {
  const { startDate = '2026-12-01', dueDate = '2027-01-30', status = 'inquiry', ...rest } = overrides;
  return {
    id: 'ord_test',
    code: 'ORD-TEST-1',
    status,
    amountCents: 300000,
    currency: 'USD',
    dueDate,
    startDate,
    milestones: planMilestones({ startDate, status }),
    payments: buildPayments({ totalCents: 300000, depositPercent: 40, startDate, deliveryDate: dueDate }),
    ...rest,
  };
};

test('workflow stages are ordered and complete', () => {
  assert.equal(ORDER_STAGES.length, 11);
  assert.equal(ORDER_STAGES[0].key, 'inquiry');
  assert.equal(ORDER_STAGES.at(-1).key, 'completed');
  for (const stage of ORDER_STAGES) {
    assert.ok(stage.artisanGuide.length >= 2, `${stage.key} needs artisan guidance`);
    assert.ok(stage.customerGuide.length >= 1, `${stage.key} needs customer guidance`);
  }
});

test('milestones and payments cover the full order value', () => {
  const milestones = planMilestones({ startDate: '2026-12-01', status: 'fabric_sourcing' });
  assert.equal(milestones.length, 11);
  assert.ok(milestones[0].completedAt, 'earlier stages are completed');
  assert.equal(milestones.find((milestone) => milestone.stage === 'fabric_sourcing').completedAt, null);
  const payments = buildPayments({ totalCents: 300000, depositPercent: 40, startDate: '2026-12-01', deliveryDate: '2027-01-30' });
  assert.equal(payments.length, 3);
  assert.equal(payments.reduce((sum, payment) => sum + payment.amountCents, 0), 300000);
  assert.equal(payments[0].amountCents, 120000);
});

test('transition guards enforce ordering and payment rules', () => {
  const order = mkOrder({ status: 'ready' });
  assert.equal(transitionCheck(order, 'delivered', { role: 'designer', isOwner: true }).allowed, false, 'balance blocks delivery');
  const paid = { ...order, payments: order.payments.map((payment) => ({ ...payment, status: 'paid' })) };
  assert.equal(transitionCheck(paid, 'delivered', { role: 'designer', isOwner: true }).allowed, true);
  assert.equal(transitionCheck(order, 'fitting', { role: 'designer', isOwner: true }).allowed, false, 'no backwards');
  assert.equal(transitionCheck(order, 'completed', { role: 'designer', isOwner: true }).allowed, false, 'one step at a time');
  assert.equal(transitionCheck(order, 'completed', { role: 'admin' }).allowed, true, 'admins may override');
  assert.equal(transitionCheck({ ...order, status: 'completed' }, 'cancelled', { role: 'admin' }).allowed, false);
  assert.equal(transitionCheck(order, 'cancelled', { role: 'customer' }).allowed, false);
});

test('decorated orders expose derived health, guides and overdue state', () => {
  const stale = mkOrder({ status: 'production', startDate: '2026-01-01', dueDate: '2026-03-01' });
  stale.milestones = stale.milestones.map((milestone) =>
    milestone.stage === 'production' ? { ...milestone, dueDate: '2026-02-01' } : milestone,
  );
  const decorated = decorateOrder(stale, new Date('2026-06-01T00:00:00Z'));
  assert.equal(decorated.health, 'at_risk');
  assert.equal(decorated.guide.key, 'production');
  assert.equal(decorated.progress, progressFor('production'));
  assert.ok(decorated.overdueCents > 0);
});

test('rescheduling keeps completed milestones intact', () => {
  const milestones = planMilestones({ startDate: '2026-01-01', status: 'fitting' });
  const rescheduled = rescheduleMilestones(milestones, 'fitting', new Date('2026-03-01T00:00:00Z'));
  const production = rescheduled.find((milestone) => milestone.stage === 'production');
  assert.ok(production.completedAt, 'completed stage keeps its completion');
  assert.equal(rescheduled.find((milestone) => milestone.stage === 'fitting').completedAt, null);
  assert.ok(rescheduled.find((milestone) => milestone.stage === 'finishing').dueDate >= '2026-03-01');
});
