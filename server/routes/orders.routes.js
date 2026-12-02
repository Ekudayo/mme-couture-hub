import crypto from 'node:crypto';
import express from 'express';
import { asyncRoute, conflict, forbidden, notFound } from '../lib/errors.js';
import { broadcastOrder } from '../lib/broadcast.js';
import { daysBetween, isoDaysFromNow, toISODate } from '../lib/dates.js';
import { ensureConversation, postMessage } from '../lib/messaging.js';
import { assert, int, isoDate, oneOf, optionalStr, required, str } from '../lib/validate.js';
import { buildPayments, nextStageKey, planMilestones, rescheduleMilestones, stageMeta, transitionCheck } from '../lib/workflow.js';
import { clientView, money, orderView } from '../lib/views.js';

const priorities = ['standard', 'rush'];
const paymentMethods = ['bank_transfer', 'card', 'cash', 'other'];

const sanitizeRefs = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 8)
    .map((item) => ({
      label: String(item?.label || 'Reference').slice(0, 100),
      url: String(item?.url || ''),
    }))
    .filter((item) => item.url.startsWith('/uploads/') || item.url.startsWith('/media/'));
};

function nextCode(store) {
  const year = new Date().getFullYear();
  let sequence = 130 + store.count('orders');
  let code = '';
  do {
    sequence += 1;
    code = `ORD-${year}-${String(sequence).padStart(4, '0')}`;
  } while (store.find('orders', (order) => order.code === code));
  return code;
}

export function createOrdersRouter({ store, io, notifier }) {
  const router = express.Router();

  const access = (req, order) => {
    const isAdmin = req.user.role === 'admin';
    const isAtelier = req.user.role === 'designer' && order.designerId === req.actor.designerId;
    const isCustomer = req.user.role === 'customer' && order.customerUserId === req.user.id;
    if (!isAdmin && !isAtelier && !isCustomer) throw forbidden('This order belongs to another atelier.');
    return { isAdmin, isAtelier, isCustomer };
  };

  const load = (req) => {
    const order = store.get('orders', req.params.id);
    if (!order) throw notFound('Order not found.');
    return { order, ...access(req, order) };
  };

  const withClientProfile = (req, order, flags) => {
    const client = store.get('clients', order.clientId);
    const privateView = flags.isAdmin || flags.isAtelier || (flags.isCustomer && client?.userId === req.user.id);
    return client ? clientView(store, client, { privateView }) : null;
  };

  router.get(
    '/',
    asyncRoute((req, res) => {
      let orders = store.all('orders');
      if (req.user.role === 'designer') orders = orders.filter((order) => order.designerId === req.actor.designerId);
      if (req.user.role === 'customer') orders = orders.filter((order) => order.customerUserId === req.user.id);
      if (req.user.role === 'admin' && req.query.designerId) {
        orders = orders.filter((order) => order.designerId === req.query.designerId);
      }
      if (req.query.status) {
        const status = String(req.query.status);
        orders = orders.filter((order) => order.status === status);
      }
      let views = orders.map((order) => orderView(store, order));
      if (req.query.health) views = views.filter((order) => order.health === req.query.health);
      if (req.query.q) {
        const q = String(req.query.q).toLowerCase();
        views = views.filter((order) =>
          [order.code, order.title, order.client?.name, order.designer?.atelierName]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(q)),
        );
      }
      views.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
      if (req.query.limit) views = views.slice(0, Math.max(1, Math.min(200, Number(req.query.limit) || 50)));
      res.json({ orders: views });
    }),
  );

  router.post(
    '/',
    asyncRoute((req, res) => {
      const role = req.user.role;
      if (role === 'admin') throw forbidden('Administrators monitor orders rather than creating them. Use a designer account.');
      const startDate = toISODate(new Date());

      let designerId;
      let client;

      if (role === 'designer') {
        if (req.designer.status !== 'active') throw forbidden('Your atelier must be approved before opening orders.');
        designerId = req.actor.designerId;
        required(req.body, ['clientId', 'title', 'amountCents', 'dueDate']);
        client = store.get('clients', req.body.clientId);
        if (!client || client.designerId !== designerId) throw forbidden('That client does not belong to your atelier.');
      } else {
        designerId = req.actor.designerId;
        if (!designerId) throw forbidden('Your client profile is not linked to an atelier.');
        client = store.find('clients', (row) => row.userId === req.user.id && row.designerId === designerId);
        if (!client) throw forbidden('Your client profile is missing. Contact your atelier.');
        required(req.body, ['title', 'budgetCents', 'dueDate']);
        const designer = store.get('designers', designerId);
        if (!designer || designer.status !== 'active') throw forbidden('Your atelier is not accepting commissions right now.');
      }

      const title = str(req.body.title, { name: 'title', min: 3, max: 140 });
      const description = optionalStr(req.body.description, { name: 'brief', max: 2000 });
      const garmentType = optionalStr(req.body.garmentType, { name: 'garment type', max: 80 }) || 'Bespoke piece';
      const amountCents = int(role === 'designer' ? req.body.amountCents : req.body.budgetCents, {
        name: 'order value',
        min: 5000,
        max: 100_000_000,
      });
      const dueDate = isoDate(req.body.dueDate, 'delivery date');
      const lead = daysBetween(startDate, dueDate);
      assert(lead >= 5, 'Choose a delivery date at least five days out.', 422);
      const depositPercent = req.body.depositPercent === undefined
        ? 40
        : int(req.body.depositPercent, { name: 'deposit percentage', min: 10, max: 90 });
      const priority = oneOf(req.body.priority || 'standard', priorities, 'priority');
      let collectionId = null;
      if (req.body.collectionId) {
        const collection = store.get('collections', req.body.collectionId);
        if (!collection || collection.designerId !== designerId) throw forbidden('That collection belongs to another atelier.');
        collectionId = collection.id;
      }

      const now = new Date();
      const customerUserId = client.userId;
      const designer = store.get('designers', designerId);
      const orderId = `ord_${crypto.randomUUID().slice(0, 8)}`;
      const code = nextCode(store);
      const payments = buildPayments({ totalCents: amountCents, depositPercent, startDate, deliveryDate: dueDate });
      const order = store.insert('orders', {
        id: orderId,
        code,
        designerId,
        designerUserId: designer.userId,
        clientId: client.id,
        customerUserId,
        title,
        description,
        garmentType,
        amountCents,
        currency: designer.currency || 'USD',
        depositPercent,
        status: 'inquiry',
        priority,
        startDate,
        dueDate,
        collectionId,
        styleRefs: sanitizeRefs(req.body.styleRefs),
        fabricSpecs: [],
        deliveryAddress: optionalStr(req.body.deliveryAddress, { name: 'delivery address', max: 300 }) || '',
        notes: optionalStr(req.body.notes, { name: 'notes', max: 1200 }),
        payments,
        milestones: planMilestones({ startDate, status: 'inquiry' }),
        history: [
          {
            id: `hist_${crypto.randomUUID().slice(0, 8)}`,
            at: now.toISOString(),
            type: 'created',
            message: role === 'designer' ? 'Order opened by the atelier.' : 'Commission requested by the client.',
            actorId: req.user.id,
            actorRole: role,
          },
        ],
        createdBy: req.user.id,
      });

      const conversation = ensureConversation(store, {
        designerId,
        clientId: client.id,
        subject: `${designer.atelierName} · ${client.name}`,
      });
      const deposit = payments[0];
      postMessage({
        store,
        io,
        notifier,
        conversation,
        sender: { id: 'system', role: 'system', name: 'Atelier Hub' },
        type: 'milestone',
        body: `Order ${code} opened: "${title}". Deposit of ${money(deposit.amountCents, order.currency)} is due ${deposit.dueDate}.`,
        milestone: {
          label: 'Order opened',
          state: 'completed',
          dueDate: deposit.dueDate,
          orderId: order.id,
          orderCode: code,
          orderTitle: title,
        },
        notify: false,
      });

      if (role === 'designer') {
        notifier.send({
          userIds: [customerUserId],
          type: 'order',
          title: `New commission opened · ${code}`,
          body: `${designer.atelierName} opened "${title}". Review the brief, deposit schedule and delivery window.`,
          link: `#/orders/${order.id}`,
          meta: { orderId: order.id, designerId },
        });
      } else {
        notifier.send({
          userIds: [designer.userId],
          type: 'order',
          title: `New commission request · ${code}`,
          body: `${client.name} requested "${title}" with a budget of ${money(amountCents, order.currency)}.`,
          link: `#/orders/${order.id}`,
          meta: { orderId: order.id, designerId },
        });
      }
      broadcastOrder(io, store, order, 'order:created');
      res.status(201).json({ order: orderView(store, order), clientProfile: withClientProfile(req, order, { isAtelier: role === 'designer', isCustomer: role === 'customer' }) });
    }),
  );

  router.get(
    '/:id',
    asyncRoute((req, res) => {
      const { order, ...flags } = load(req);
      res.json({
        order: orderView(store, order),
        clientProfile: flags.isCustomer ? clientView(store, store.get('clients', order.clientId), { privateView: true }) : withClientProfile(req, order, flags),
        permissions: {
          isAdmin: flags.isAdmin,
          isAtelier: flags.isAtelier,
          isCustomer: flags.isCustomer,
          canAdvance: flags.isAdmin || flags.isAtelier,
          canPay: flags.isCustomer || flags.isAdmin || flags.isAtelier,
        },
      });
    }),
  );

  router.patch(
    '/:id',
    asyncRoute((req, res) => {
      const { order, ...flags } = load(req);
      if (flags.isCustomer) {
        if (req.body.deliveryAddress === undefined) throw forbidden('Clients can only update the delivery address on an order.');
        const updated = store.update('orders', order.id, {
          deliveryAddress: optionalStr(req.body.deliveryAddress, { name: 'delivery address', max: 300 }),
        });
        return res.json({ order: orderView(store, updated) });
      }
      if (!flags.isAtelier && !flags.isAdmin) throw forbidden();
      const patch = {};
      if (req.body.dueDate !== undefined) {
        const dueDate = isoDate(req.body.dueDate, 'delivery date');
        const lead = daysBetween(toISODate(new Date()), dueDate);
        assert(lead >= 3, 'Delivery date must be at least three days out.', 422);
        patch.dueDate = dueDate;
        patch.milestones = rescheduleMilestones(order.milestones || [], order.status, new Date());
        if (Array.isArray(order.payments)) {
          patch.payments = order.payments.map((payment) => {
            if (payment.key === 'balance' && payment.status !== 'paid') {
              const balanceDue = isoDaysFromNow(Math.max(1, lead - 5));
              return { ...payment, dueDate: balanceDue };
            }
            return payment;
          });
        }
      }
      if (req.body.priority !== undefined) patch.priority = oneOf(req.body.priority, priorities, 'priority');
      if (req.body.notes !== undefined) patch.notes = optionalStr(req.body.notes, { name: 'notes', max: 1200 });
      if (req.body.garmentType !== undefined) patch.garmentType = str(req.body.garmentType, { name: 'garment type', max: 80 });
      if (req.body.description !== undefined) patch.description = optionalStr(req.body.description, { name: 'brief', max: 2000 });
      if (req.body.deliveryAddress !== undefined) patch.deliveryAddress = optionalStr(req.body.deliveryAddress, { name: 'delivery address', max: 300 });
      if (req.body.collectionId !== undefined) {
        if (req.body.collectionId === null || req.body.collectionId === '') {
          patch.collectionId = null;
        } else {
          const collection = store.get('collections', req.body.collectionId);
          if (!collection || collection.designerId !== order.designerId) throw forbidden('Unknown collection for this atelier.');
          patch.collectionId = collection.id;
        }
      }
      const updated = store.update('orders', order.id, patch);
      broadcastOrder(io, store, updated);
      res.json({ order: orderView(store, updated) });
    }),
  );

  router.post(
    '/:id/advance',
    asyncRoute((req, res) => {
      const { order, ...flags } = load(req);
      if (!flags.isAtelier && !flags.isAdmin) throw forbidden('Only the atelier can move an order forward.');
      const target = req.body.stage ? String(req.body.stage) : nextStageKey(order.status);
      if (!target) throw conflict('This order is already at the final stage.');
      const check = transitionCheck(order, target, {
        role: req.user.role,
        isOwner: flags.isAtelier,
      });
      if (!check.allowed) throw conflict(check.reason);
      const meta = stageMeta(target);
      const now = new Date();
      const milestones = rescheduleMilestones(order.milestones || [], target, now).map((milestone) => {
        if ((target === 'delivered' && milestone.stage === 'delivered') || (target === 'completed' && milestone.stage === 'completed')) {
          return { ...milestone, completedAt: now.toISOString() };
        }
        return milestone;
      });
      const history = [
        ...(order.history || []),
        {
          id: `hist_${crypto.randomUUID().slice(0, 8)}`,
          at: now.toISOString(),
          type: 'stage',
          stage: target,
          message: `Advanced to ${meta.label}.${req.body.note ? ` ${String(req.body.note).slice(0, 300)}` : ''}`,
          actorId: req.user.id,
          actorRole: req.user.role,
        },
      ];
      const updated = store.update('orders', order.id, {
        status: target,
        milestones,
        history,
        ...(target === 'delivered' ? { deliveredAt: now.toISOString() } : {}),
        ...(target === 'completed' ? { completedAt: now.toISOString() } : {}),
      });

      const conversation = ensureConversation(store, { designerId: order.designerId, clientId: order.clientId });
      postMessage({
        store,
        io,
        notifier,
        conversation,
        sender: { id: 'system', role: 'system', name: 'Atelier Hub' },
        type: 'milestone',
        body: `Order ${order.code} moved to ${meta.label}. ${meta.summary}`,
        milestone: {
          label: meta.label,
          state: 'current',
          dueDate: milestones.find((milestone) => milestone.stage === target)?.dueDate,
          orderId: order.id,
          orderCode: order.code,
          orderTitle: order.title,
        },
        notify: false,
      });
      notifier.send({
        ...notifier.orderAudience(order),
        type: 'order_stage',
        title: `${meta.label} · ${order.code}`,
        body: `${order.title} moved to ${meta.label}. ${meta.summary}`,
        link: `#/orders/${order.id}`,
        meta: { orderId: order.id, designerId: order.designerId, stage: target },
        dedupeKey: `stage:${order.id}:${target}`,
      });
      broadcastOrder(io, store, updated);
      res.json({ order: orderView(store, updated) });
    }),
  );

  router.post(
    '/:id/payments/:paymentId/pay',
    asyncRoute((req, res) => {
      const { order, ...flags } = load(req);
      if (!flags.isAdmin && !flags.isAtelier && !flags.isCustomer) throw forbidden();
      if (order.status === 'cancelled') throw conflict('Cancelled orders cannot take payments.');
      const payment = (order.payments || []).find((row) => row.id === req.params.paymentId);
      if (!payment) throw notFound('Payment instalment not found.');
      if (payment.status === 'paid') throw conflict('This instalment is already settled.');
      const now = new Date();
      const method = oneOf(req.body.method || 'bank_transfer', paymentMethods, 'method');
      const reference = optionalStr(req.body.reference, { name: 'reference', max: 80 }) ||
        `SIM-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      const payments = order.payments.map((row) =>
        row.id === payment.id
          ? { ...row, status: 'paid', paidAt: now.toISOString(), method, reference, recordedBy: req.user.id }
          : row,
      );
      const history = [
        ...(order.history || []),
        {
          id: `hist_${crypto.randomUUID().slice(0, 8)}`,
          at: now.toISOString(),
          type: 'payment',
          message: `${payment.label} of ${money(payment.amountCents, order.currency)} marked paid (${method}).`,
          actorId: req.user.id,
          actorRole: req.user.role,
        },
      ];
      const updated = store.update('orders', order.id, { payments, history });
      const outstanding = payments.filter((row) => row.status !== 'paid');
      const conversation = ensureConversation(store, { designerId: order.designerId, clientId: order.clientId });
      postMessage({
        store,
        io,
        notifier,
        conversation,
        sender: { id: 'system', role: 'system', name: 'Atelier Hub' },
        type: 'text',
        body: `Payment received: ${payment.label} · ${money(payment.amountCents, order.currency)}. ${outstanding.length ? `${outstanding.length} instalment(s) remain.` : 'The payment schedule is complete.'}`,
        notify: false,
      });
      notifier.send({
        ...notifier.orderAudience(order),
        type: 'payment',
        title: `Payment recorded · ${order.code}`,
        body: `${payment.label} of ${money(payment.amountCents, order.currency)} cleared via ${method}. ${outstanding.length ? '' : 'The order is fully paid.'}`,
        link: `#/orders/${order.id}`,
        meta: { orderId: order.id, designerId: order.designerId, paymentId: payment.id },
      });
      broadcastOrder(io, store, updated);
      res.json({ order: orderView(store, updated) });
    }),
  );

  router.post(
    '/:id/cancel',
    asyncRoute((req, res) => {
      const { order, ...flags } = load(req);
      if (!flags.isAdmin && !flags.isAtelier) throw forbidden('Only the atelier or an administrator can cancel an order.');
      const check = transitionCheck(order, 'cancelled', { role: req.user.role, isOwner: flags.isAtelier });
      if (!check.allowed) throw conflict(check.reason);
      const reason = optionalStr(req.body.reason, { name: 'reason', max: 400 }) || 'No reason supplied';
      const now = new Date();
      const updated = store.update('orders', order.id, {
        status: 'cancelled',
        cancelledAt: now.toISOString(),
        cancelReason: reason,
        history: [
          ...(order.history || []),
          {
            id: `hist_${crypto.randomUUID().slice(0, 8)}`,
            at: now.toISOString(),
            type: 'cancelled',
            message: `Order cancelled: ${reason}`,
            actorId: req.user.id,
            actorRole: req.user.role,
          },
        ],
      });
      const conversation = ensureConversation(store, { designerId: order.designerId, clientId: order.clientId });
      postMessage({
        store,
        io,
        notifier,
        conversation,
        sender: { id: 'system', role: 'system', name: 'Atelier Hub' },
        body: `Order ${order.code} was cancelled. Reason: ${reason}`,
        notify: false,
      });
      notifier.send({
        ...notifier.orderAudience(order),
        type: 'order_cancelled',
        title: `Order cancelled · ${order.code}`,
        body: `"${order.title}" was cancelled. ${reason}`,
        link: `#/orders/${order.id}`,
        meta: { orderId: order.id, designerId: order.designerId },
      });
      broadcastOrder(io, store, updated);
      res.json({ order: orderView(store, updated) });
    }),
  );

  return router;
}
