import { daysBetween, toISODate } from './dates.js';
import { decorateOrder, isTerminal } from './workflow.js';

export const AUTOMATION_RULES = [
  {
    key: 'milestone_due_soon',
    label: 'Stage deadline approaching',
    description: 'Reminds the atelier and client when the active production stage is within 3 days of its forecast date.',
  },
  {
    key: 'milestone_overdue',
    label: 'Stage overdue',
    description: 'Escalates any stage that has passed its forecast date until the milestone is completed.',
  },
  {
    key: 'payment_due_soon',
    label: 'Payment due soon',
    description: 'Nudges clients seven days before an instalment is due and keeps the atelier informed.',
  },
  {
    key: 'payment_overdue',
    label: 'Payment overdue',
    description: 'Flags unpaid instalments past their due date and blocks delivery until the balance clears.',
  },
  {
    key: 'delivery_countdown',
    label: 'Delivery countdown',
    description: 'Sends final delivery checklists when an order is within one week of its promised date.',
  },
  {
    key: 'collection_deadline',
    label: 'Collection deadline radar',
    description: 'Warns ateliers at 21, 7 and 1 days before a collection deadline, and notifies clients with pieces in that collection.',
  },
  {
    key: 'designer_verification',
    label: 'Atelier verification queue',
    description: 'Prompts the platform administrators when a new atelier has been waiting more than two days for approval.',
  },
];

const money = (cents, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format((cents || 0) / 100);

/**
 * One deterministic pass over the platform. Safe to run as often as you like:
 * every notification carries a dedupeKey so a reminder fires once per window.
 */
export function runAutomationCycle({ store, notifier, now = new Date() }) {
  const startedAt = new Date().toISOString();
  const today = toISODate(now);
  const summary = { startedAt, finishedAt: null, notifications: 0, checks: 0, actions: [] };

  const record = (type, message, meta = {}) => {
    if (summary.actions.length < 60) summary.actions.push({ type, message, at: new Date().toISOString(), ...meta });
  };

  const track = (created, message, meta) => {
    if (!created.length) return;
    summary.notifications += created.length;
    record('notification', message, meta);
  };

  const openOrders = store.all('orders').filter((order) => !isTerminal(order.status));

  for (const order of openOrders) {
    summary.checks += 1;
    const decorated = decorateOrder(order, now);
    const audience = notifier.orderAudience(order);
    const meta = {
      orderId: order.id,
      orderCode: order.code,
      designerId: order.designerId,
      currency: order.currency,
    };

    const activeMilestone = decorated.milestones.find((milestone) => milestone.state === 'current' || milestone.state === 'overdue');
    if (activeMilestone) {
      const delta = daysBetween(today, activeMilestone.dueDate);
      if (delta < 0) {
        track(
          notifier.send({
            ...audience,
            type: 'milestone_overdue',
            title: `Stage overdue · ${order.code}`,
            body: `"${activeMilestone.label}" passed its forecast date ${Math.abs(delta)} day(s) ago. Confirm a revised delivery date with your ${order.customerUserId ? 'client' : 'atelier'}.`,
            link: `#/orders/${order.id}`,
            meta: { ...meta, stage: activeMilestone.stage },
            dedupeKey: `milestone-overdue:${order.id}:${activeMilestone.stage}`,
          }),
          `${order.code}: "${activeMilestone.label}" overdue`,
          meta,
        );
      } else if (delta <= 3) {
        track(
          notifier.send({
            ...audience,
            type: 'milestone_due_soon',
            title: `Stage due in ${delta || 'under a'} day(s) · ${order.code}`,
            body: `"${activeMilestone.label}" is forecast for ${activeMilestone.dueDate}. Review the workflow guide for the next actions.`,
            link: `#/orders/${order.id}`,
            meta: { ...meta, stage: activeMilestone.stage },
            dedupeKey: `milestone-soon:${order.id}:${activeMilestone.stage}`,
          }),
          `${order.code}: "${activeMilestone.label}" due soon`,
          meta,
        );
      }
    }

    for (const payment of decorated.payments) {
      if (payment.state === 'overdue') {
        track(
          notifier.send({
            ...audience,
            type: 'payment_overdue',
            title: `Payment overdue · ${order.code}`,
            body: `${payment.label} of ${money(payment.amountCents, order.currency)} was due on ${payment.dueDate}. Delivery is blocked until the balance clears.`,
            link: `#/orders/${order.id}`,
            meta: { ...meta, paymentId: payment.id },
            dedupeKey: `payment-overdue:${payment.id}`,
          }),
          `${order.code}: ${payment.label} overdue`,
          meta,
        );
      } else if (payment.state === 'due_soon') {
        track(
          notifier.send({
            ...audience,
            type: 'payment_due_soon',
            title: `Payment due ${payment.dueDate} · ${order.code}`,
            body: `${payment.label} of ${money(payment.amountCents, order.currency)} is scheduled for ${payment.dueDate}. Settle it from the order page to keep production on track.`,
            link: `#/orders/${order.id}`,
            meta: { ...meta, paymentId: payment.id },
            dedupeKey: `payment-soon:${payment.id}`,
          }),
          `${order.code}: ${payment.label} due soon`,
          meta,
        );
      }
    }

    if (decorated.daysToDelivery !== null && decorated.daysToDelivery >= 0 && decorated.daysToDelivery <= 7) {
      const bucket = decorated.daysToDelivery <= 1 ? 'T-1' : decorated.daysToDelivery <= 3 ? 'T-3' : 'T-7';
      track(
        notifier.send({
          ...audience,
          type: 'delivery_countdown',
          title: `Delivery in ${decorated.daysToDelivery} day(s) · ${order.code}`,
          body: `"${order.title}" is promised for ${order.dueDate}. Complete the final quality checklist and confirm the delivery address.`,
          link: `#/orders/${order.id}`,
          meta,
          dedupeKey: `delivery-soon:${order.id}:${bucket}`,
        }),
        `${order.code}: delivery countdown ${bucket}`,
        meta,
      );
    }
  }

  for (const collection of store.all('collections')) {
    if (!collection.deadlineDate || ['launched', 'archived'].includes(collection.status)) continue;
    summary.checks += 1;
    const designer = store.get('designers', collection.designerId);
    if (!designer) continue;
    const delta = daysBetween(today, collection.deadlineDate);
    let bucket = null;
    if (delta < 0) bucket = 'overdue';
    else if (delta <= 1) bucket = 'T-1';
    else if (delta <= 7) bucket = 'T-7';
    else if (delta <= 21) bucket = 'T-21';
    if (!bucket) continue;

    const collectionOrders = store.all(
      'orders',
      (order) => order.collectionId === collection.id && !isTerminal(order.status),
    );
    const clientUserIds = [...new Set(collectionOrders.map((order) => order.customerUserId).filter(Boolean))];

    track(
      notifier.send({
        userIds: [designer.userId],
        type: 'collection_deadline',
        title: `Collection deadline ${bucket === 'overdue' ? 'passed' : bucket} · ${collection.name}`,
        body: `"${collection.name}" ${delta < 0 ? `closed ${Math.abs(delta)} day(s) ago` : `is due in ${delta} day(s)`}. ${collectionOrders.length} order(s) still in production for this collection.`,
        link: '#/collections',
        meta: { collectionId: collection.id, designerId: designer.id, deadlineDate: collection.deadlineDate },
        dedupeKey: `collection:${collection.id}:${bucket}`,
      }),
      `Collection "${collection.name}" ${bucket}`,
      { designerId: designer.id },
    );

    if (clientUserIds.length) {
      track(
        notifier.send({
          userIds: clientUserIds,
          type: 'collection_deadline',
          title: `Upcoming atelier deadline · ${collection.name}`,
          body: `Your atelier is finalising "${collection.name}". Pieces in this collection are scheduled around ${collection.deadlineDate}. Contact your atelier if you need a fitting before then.`,
          link: '#/orders',
          meta: { collectionId: collection.id, designerId: designer.id },
          dedupeKey: `collection-client:${collection.id}:${bucket}`,
        }),
        `Clients notified about "${collection.name}"`,
        { designerId: designer.id },
      );
    }
  }

  for (const designer of store.all('designers', (row) => row.status === 'pending')) {
    summary.checks += 1;
    const waiting = daysBetween(designer.createdAt, now);
    if (waiting < 2) continue;
    const admins = notifier.send({
      includeAdmins: true,
      type: 'designer_verification',
      title: `Atelier awaiting verification · ${designer.atelierName}`,
      body: `${designer.atelierName} (${designer.location || 'location not set'}) has been waiting ${waiting} days for onboarding review.`,
      link: '#/designers',
      meta: { designerId: designer.id },
      dedupeKey: `designer-pending:${designer.id}`,
    });
    track(admins, `Admins reminded about ${designer.atelierName}`, { designerId: designer.id });
  }

  summary.finishedAt = new Date().toISOString();
  const run = store.insert('automationRuns', summary);
  const runs = store.all('automationRuns').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  for (const stale of runs.slice(0, Math.max(0, runs.length - 40))) store.remove('automationRuns', stale.id);
  return run;
}
