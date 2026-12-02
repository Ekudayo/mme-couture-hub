import { addDays, daysBetween, startOfDay, toISODate } from './dates.js';

/**
 * The couture order lifecycle. Every order walks these stages in order.
 * Each stage carries the structured guidance surfaced to artisans and customers,
 * plus a nominal duration used to forecast milestone dates.
 */
export const ORDER_STAGES = [
  {
    key: 'inquiry',
    label: 'Inquiry',
    durationDays: 1,
    summary: 'Brief captured, budget and delivery window agreed.',
    artisanGuide: [
      'Log the client brief, event date, budget range and preferred silhouettes.',
      'Screen for feasibility and confirm the atelier can meet the delivery window.',
      'Send the client the consultation booking link.',
    ],
    customerGuide: [
      'Share your event date, budget range and inspiration references.',
      'Confirm the best contact channel for your consultation.',
    ],
  },
  {
    key: 'consultation',
    label: 'Consultation & measurements',
    durationDays: 3,
    summary: 'Fit consultation complete and measurements captured.',
    artisanGuide: [
      'Run the consultation and record the silhouette direction.',
      'Capture a fresh measurement set in the client profile; note posture and fit preferences.',
      'Confirm timeline and deposit expectations in writing.',
    ],
    customerGuide: [
      'Attend the consultation or send a current measurement set.',
      'Bring or describe the underpinnings and shoes you will wear with the piece.',
    ],
  },
  {
    key: 'design_approval',
    label: 'Design & sketch approval',
    durationDays: 5,
    summary: 'Sketches and costing approved by the client.',
    artisanGuide: [
      'Share two to three annotated sketches or a mood board in the client conversation.',
      'Attach the fabric board and a costed breakdown for approval.',
      'Record written approval before sourcing begins.',
    ],
    customerGuide: [
      'Review the sketches and ask for adjustments while changes are still inexpensive.',
      'Approve the final direction in the conversation so it is logged against the order.',
    ],
  },
  {
    key: 'fabric_sourcing',
    label: 'Fabric sourcing',
    durationDays: 7,
    summary: 'Fabrics and trims sourced and logged.',
    artisanGuide: [
      'Reserve meterage with the supplier and log composition, weight and colourway.',
      'Send swatch photographs through the fabric specification log.',
      'Notify the client of any substitution before cutting.',
    ],
    customerGuide: [
      'Approve the swatches and confirm any fabric substitution.',
      'Flag allergies or care requirements for delicate fibres.',
    ],
  },
  {
    key: 'pattern_making',
    label: 'Pattern making',
    durationDays: 7,
    summary: 'Bespoke block drafted and toile fitted.',
    artisanGuide: [
      'Draft the bespoke block from the client measurement set and archive the pattern version.',
      'Cut and fit a toile; record corrections in the pattern notes.',
      'Confirm the final fit before cutting the fashion fabric.',
    ],
    customerGuide: [
      'Review the toile notes and flag any fit concerns early.',
      'Keep your measurement record current if your body has changed since the consultation.',
    ],
  },
  {
    key: 'production',
    label: 'Construction',
    durationDays: 14,
    summary: 'Garment cut and constructed in the atelier.',
    artisanGuide: [
      'Cut the fashion fabric and log the cut sheet against the pattern version.',
      'Update the client at each construction checkpoint with photographs.',
      'Track internal hours so the progress payment can be invoiced on time.',
    ],
    customerGuide: [
      'Watch for construction updates and raise questions in the conversation.',
      'Keep delivery address and contact details current.',
    ],
  },
  {
    key: 'fitting',
    label: 'Fitting & alterations',
    durationDays: 7,
    summary: 'Fitting held and alteration notes captured.',
    artisanGuide: [
      'Run the fitting and capture alteration notes against the order.',
      'Update the measurement record if the fit session changed your numbers.',
      'Book the collection or delivery slot after the final fitting.',
    ],
    customerGuide: [
      'Attend the fitting in the underpinnings and shoes planned for the event.',
      'Move freely and sit during the fitting to check comfort and range of motion.',
    ],
  },
  {
    key: 'finishing',
    label: 'Finishing & quality check',
    durationDays: 3,
    summary: 'Hand-finishing, press and atelier quality check complete.',
    artisanGuide: [
      'Complete hand-finishing, pressing and the quality checklist.',
      'Photograph the finished garment for the portfolio and client sign-off.',
      'Confirm the balance payment request before release.',
    ],
    customerGuide: [
      'Confirm the final look, delivery window and delivery address.',
      'Review the care instructions shared by the atelier.',
    ],
  },
  {
    key: 'ready',
    label: 'Ready for delivery',
    durationDays: 2,
    summary: 'Garment packed; balance settled.',
    artisanGuide: [
      'Pack the garment with tissue and a care card.',
      'Confirm the balance payment has cleared before dispatch.',
      'Schedule insured delivery or collection.',
    ],
    customerGuide: [
      'Settle the balance payment to release the garment.',
      'Confirm who will receive the parcel and when.',
    ],
  },
  {
    key: 'delivered',
    label: 'Delivered',
    durationDays: 1,
    summary: 'Garment delivered and signed for.',
    artisanGuide: [
      'Record the delivery date and tracking reference.',
      'Send care instructions and a post-delivery check-in scheduled for one week.',
      'Invite the client to leave a review.',
    ],
    customerGuide: [
      'Inspect the garment on arrival and report any transit issues within 48 hours.',
      'Share feedback on the fit and finish with your atelier.',
    ],
  },
  {
    key: 'completed',
    label: 'Completed',
    durationDays: 0,
    summary: 'Order closed and archive updated.',
    artisanGuide: [
      'Archive the pattern, measurement snapshot and reference images for future commissions.',
      'Close out supplier invoices and production notes.',
    ],
    customerGuide: [
      'Your atelier keeps your measurements and pattern data on file for future orders.',
    ],
  },
];

export const TERMINAL_STATUSES = new Set(['completed', 'cancelled']);
export const STAGE_KEYS = ORDER_STAGES.map((stage) => stage.key);
export const STAGE_INDEX = Object.fromEntries(STAGE_KEYS.map((key, index) => [key, index]));

export function isTerminal(status) {
  return TERMINAL_STATUSES.has(status);
}

export function stageMeta(status) {
  return ORDER_STAGES[STAGE_INDEX[status]] || ORDER_STAGES[0];
}

export function nextStageKey(status) {
  const index = STAGE_INDEX[status];
  if (index === undefined || index >= ORDER_STAGES.length - 1) return null;
  return ORDER_STAGES[index + 1].key;
}

export function progressFor(status) {
  if (status === 'cancelled') return 0;
  const index = STAGE_INDEX[status] ?? 0;
  return Math.round((index / (ORDER_STAGES.length - 1)) * 100);
}

/**
 * Build a milestone per stage starting from the order start date.
 * Completed stages are marked with completedAt when an order is seeded at a later stage.
 */
export function planMilestones({ startDate, status = 'inquiry' }) {
  const start = new Date(`${toISODate(startDate)}T00:00:00.000Z`);
  const currentIndex = STAGE_INDEX[status] ?? 0;
  let cursor = 0;
  return ORDER_STAGES.map((stage, index) => {
    cursor += stage.durationDays;
    const dueDate = toISODate(addDays(start, cursor));
    const completed = index < currentIndex;
    return {
      stage: stage.key,
      label: stage.label,
      dueDate,
      completedAt: completed ? new Date(`${dueDate}T17:00:00.000Z`).toISOString() : null,
    };
  });
}

/**
 * Re-forecast the remaining milestones from "now" whenever a stage advances.
 * Completed stages stay untouched so the audit trail is preserved.
 */
export function rescheduleMilestones(milestones, status, from = new Date()) {
  const currentIndex = STAGE_INDEX[status] ?? 0;
  let cursor = 0;
  return ORDER_STAGES.map((stage, index) => {
    const existing = milestones.find((milestone) => milestone.stage === stage.key);
    if (index < currentIndex) {
      return {
        stage: stage.key,
        label: stage.label,
        dueDate: existing?.dueDate || toISODate(from),
        completedAt: existing?.completedAt || new Date().toISOString(),
      };
    }
    cursor += stage.durationDays;
    return {
      stage: stage.key,
      label: stage.label,
      dueDate: toISODate(addDays(from, cursor)),
      completedAt: null,
    };
  });
}

/**
 * Three-instalment schedule: deposit, progress and balance.
 * Dates are anchored to the delivery date so reminders stay meaningful.
 */
export function buildPayments({ totalCents, depositPercent = 40, startDate, deliveryDate }) {
  const total = Math.max(0, Math.round(totalCents));
  const deposit = Math.round((total * Math.min(90, Math.max(10, depositPercent))) / 100);
  const progress = Math.round((total - deposit) * 0.5);
  const balance = total - deposit - progress;
  const start = new Date(`${toISODate(startDate)}T00:00:00.000Z`);
  const delivery = new Date(`${toISODate(deliveryDate)}T00:00:00.000Z`);
  const progressDue = addDays(start, 21);
  const balanceDue = addDays(delivery, -5);
  return [
    { key: 'deposit', label: 'Deposit', amountCents: deposit, dueDate: toISODate(addDays(start, 2)), status: 'pending' },
    {
      key: 'progress',
      label: 'Progress payment',
      amountCents: progress,
      dueDate: toISODate(progressDue > delivery ? addDays(delivery, -21) : progressDue),
      status: 'pending',
    },
    {
      key: 'balance',
      label: 'Balance on delivery',
      amountCents: balance,
      dueDate: toISODate(balanceDue > start ? balanceDue : start),
      status: 'pending',
    },
  ].map((payment) => ({ ...payment, id: `pay_${payment.key}_${Math.random().toString(36).slice(2, 10)}`, paidAt: null, method: null, reference: null }));
}

export function paymentState(payment, todayIso) {
  if (payment.status === 'paid') return 'paid';
  if (payment.dueDate && payment.dueDate < todayIso) return 'overdue';
  if (payment.dueDate && daysBetween(todayIso, payment.dueDate) <= 7) return 'due_soon';
  return 'pending';
}

/**
 * Adds derived state to a stored order: milestone status, overdue flags, totals,
 * current guide and the next permitted transition. Stored data stays authoritative.
 */
export function decorateOrder(order, now = new Date()) {
  const todayIso = toISODate(now);
  const currentIndex = STAGE_INDEX[order.status] ?? 0;
  const stage = order.status === 'cancelled' ? null : ORDER_STAGES[currentIndex];
  const milestones = (order.milestones || []).map((milestone) => {
    const index = STAGE_INDEX[milestone.stage] ?? 0;
    let state = 'upcoming';
    if (order.status === 'cancelled') state = 'cancelled';
    else if (milestone.completedAt || index < currentIndex) state = 'completed';
    else if (index === currentIndex) state = milestone.dueDate < todayIso ? 'overdue' : 'current';
    return { ...milestone, state };
  });

  const payments = (order.payments || []).map((payment) => ({
    ...payment,
    state: order.status === 'cancelled' ? 'cancelled' : paymentState(payment, todayIso),
  }));

  const paidCents = payments.filter((payment) => payment.status === 'paid').reduce((sum, payment) => sum + payment.amountCents, 0);
  const outstandingCents = payments.filter((payment) => payment.status !== 'paid').reduce((sum, payment) => sum + payment.amountCents, 0);
  const overdueCents = payments.filter((payment) => payment.state === 'overdue').reduce((sum, payment) => sum + payment.amountCents, 0);
  const daysToDelivery = order.dueDate ? daysBetween(todayIso, order.dueDate) : null;

  let health = 'on_track';
  if (order.status === 'cancelled' || order.status === 'completed') health = 'closed';
  else if (overdueCents > 0 || milestones.some((milestone) => milestone.state === 'overdue')) health = 'at_risk';
  else if (daysToDelivery !== null && daysToDelivery <= 7) health = 'due_soon';

  const next = nextStageKey(order.status);
  return {
    ...order,
    stage,
    progress: progressFor(order.status),
    milestones,
    payments,
    paidCents,
    outstandingCents,
    overdueCents,
    daysToDelivery,
    health,
    nextStage: next ? { key: next, ...stageMeta(next) } : null,
    guide: stage ? { key: stage.key, label: stage.label, summary: stage.summary, artisan: stage.artisanGuide, customer: stage.customerGuide } : null,
    decoratedAt: new Date().toISOString(),
  };
}

export function transitionCheck(order, targetStage, { role, isOwner } = {}) {
  if (!targetStage) return { allowed: false, reason: 'No target stage supplied.' };
  if (!STAGE_INDEX[targetStage] && targetStage !== 'cancelled') return { allowed: false, reason: 'Unknown workflow stage.' };
  if (TERMINAL_STATUSES.has(order.status)) return { allowed: false, reason: `This order is already ${order.status}.` };
  if (targetStage === 'cancelled') {
    return role === 'admin' || (role === 'designer' && isOwner)
      ? { allowed: true, reason: '' }
      : { allowed: false, reason: 'Only the atelier or an administrator can cancel an order.' };
  }
  const targetIndex = STAGE_INDEX[targetStage];
  const currentIndex = STAGE_INDEX[order.status] ?? 0;
  if (targetIndex <= currentIndex) return { allowed: false, reason: 'Orders can only move forward through the workflow.' };
  if (role !== 'admin') {
    if (role !== 'designer' || !isOwner) return { allowed: false, reason: 'Only the atelier can advance this order.' };
    if (targetIndex !== currentIndex + 1) return { allowed: false, reason: 'Advance the order one stage at a time.' };
    if (targetStage === 'delivered') {
      const outstanding = (order.payments || []).filter((payment) => payment.status !== 'paid');
      if (outstanding.length > 0) return { allowed: false, reason: 'Settle the outstanding balance before marking the order delivered.' };
    }
  }
  return { allowed: true, reason: '' };
}

export function orderHealthLabel(health) {
  return { on_track: 'On track', due_soon: 'Due soon', at_risk: 'At risk', closed: 'Closed' }[health] || 'On track';
}
