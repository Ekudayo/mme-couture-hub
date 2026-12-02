import express from 'express';
import { asyncRoute, conflict, forbidden, notFound } from '../lib/errors.js';
import { ensureConversation, postMessage } from '../lib/messaging.js';
import { assert, optionalStr, required, str } from '../lib/validate.js';
import { conversationView } from '../lib/views.js';
import { rooms } from '../lib/rooms.js';

const cleanAttachments = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 6)
    .map((item) => ({
      name: String(item?.name || 'attachment').slice(0, 140),
      url: String(item?.url || ''),
      type: String(item?.type || 'image/png').slice(0, 60),
      size: Number(item?.size) || 0,
    }))
    .filter((item) => item.url.startsWith('/uploads/') || item.url.startsWith('/media/'));
};

const cleanFabricSpec = (input) => {
  assert(input && typeof input === 'object', 'A fabric specification payload is required.', 422);
  return {
    fabricName: str(input.fabricName, { name: 'fabric name', min: 2, max: 120 }),
    composition: optionalStr(input.composition, { name: 'composition', max: 160 }),
    weightGsm: input.weightGsm === undefined || input.weightGsm === '' ? null : Number(input.weightGsm),
    colorway: optionalStr(input.colorway, { name: 'colourway', max: 80 }),
    supplier: optionalStr(input.supplier, { name: 'supplier', max: 120 }),
    quantityMeters: input.quantityMeters === undefined || input.quantityMeters === '' ? null : Number(input.quantityMeters),
    unit: ['meters', 'yards', 'pieces'].includes(input.unit) ? input.unit : 'meters',
    notes: optionalStr(input.notes, { name: 'fabric notes', max: 800 }),
    referenceUrl: String(input.referenceUrl || '').startsWith('/uploads/') ? String(input.referenceUrl) : null,
  };
};

export function createMessagesRouter({ store, io, notifier }) {
  const router = express.Router();

  const load = (req) => {
    const conversation = store.get('conversations', req.params.id);
    if (!conversation) throw notFound('Conversation not found.');
    const isAdmin = req.user.role === 'admin';
    const isAtelier = req.user.role === 'designer' && conversation.designerId === req.actor.designerId;
    const isCustomer = req.user.role === 'customer' && conversation.customerUserId === req.user.id;
    if (!isAdmin && !isAtelier && !isCustomer) throw forbidden('This conversation belongs to another atelier.');
    return { conversation, isAdmin, isAtelier, isCustomer };
  };

  router.get(
    '/',
    asyncRoute((req, res) => {
      let conversations = store.all('conversations');
      if (req.user.role === 'designer') {
        conversations = conversations.filter((conversation) => conversation.designerId === req.actor.designerId);
      } else if (req.user.role === 'customer') {
        conversations = conversations.filter((conversation) => conversation.customerUserId === req.user.id);
      }
      const views = conversations
        .map((conversation) => conversationView(store, conversation, req.user.id))
        .sort((a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt)));
      res.json({ conversations: views, unreadTotal: views.reduce((sum, view) => sum + view.unread, 0) });
    }),
  );

  router.post(
    '/',
    asyncRoute((req, res) => {
      if (req.user.role === 'admin') throw forbidden('Administrators monitor conversations but do not open new threads.');
      let conversation;
      if (req.user.role === 'designer') {
        required(req.body, ['clientId']);
        const client = store.get('clients', req.body.clientId);
        if (!client || client.designerId !== req.actor.designerId) throw forbidden('That client belongs to another atelier.');
        conversation = ensureConversation(store, {
          designerId: req.actor.designerId,
          clientId: client.id,
          subject: optionalStr(req.body.subject, { name: 'subject', max: 140 }) || undefined,
        });
      } else {
        const designerId = req.body.designerId || req.actor.designerId;
        if (designerId !== req.actor.designerId) throw forbidden('You can only message your own atelier.');
        const client = store.find('clients', (row) => row.userId === req.user.id && row.designerId === designerId);
        if (!client) throw forbidden('Your client profile is missing.');
        conversation = ensureConversation(store, {
          designerId,
          clientId: client.id,
          subject: optionalStr(req.body.subject, { name: 'subject', max: 140 }) || undefined,
        });
      }
      res.status(201).json({ conversation: conversationView(store, conversation, req.user.id) });
    }),
  );

  router.get(
    '/:id',
    asyncRoute((req, res) => {
      const { conversation } = load(req);
      const messages = store
        .all('messages', (message) => message.conversationId === conversation.id)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      const orders = store.all(
        'orders',
        (order) => order.designerId === conversation.designerId && order.clientId === conversation.clientId,
      );
      res.json({
        conversation: conversationView(store, conversation, req.user.id),
        messages: messages.slice(-300),
        orders: orders.map((order) => ({
          id: order.id,
          code: order.code,
          title: order.title,
          status: order.status,
          dueDate: order.dueDate,
          amountCents: order.amountCents,
          currency: order.currency,
        })),
      });
    }),
  );

  router.post(
    '/:id/messages',
    asyncRoute((req, res) => {
      const { conversation, isAdmin, isAtelier, isCustomer } = load(req);
      if (isAdmin) throw forbidden('Administrators have read-only oversight of conversations.');
      if (isAtelier && req.designer.status !== 'active') throw forbidden('Your atelier must be approved before replying to clients.');
      if (!isAtelier && !isCustomer) throw forbidden();
      const type = ['text', 'image', 'fabric_spec'].includes(req.body.type) ? req.body.type : 'text';
      const body = optionalStr(req.body.body, { name: 'message', max: 4000 });
      const attachments = cleanAttachments(req.body.attachments);
      const fabricSpec = type === 'fabric_spec' ? cleanFabricSpec(req.body.fabricSpec) : null;
      if (type === 'text') assert(body.length >= 1, 'Write a message before sending.', 422);
      if (type === 'image') assert(attachments.length >= 1, 'Attach at least one image.', 422);
      if (type === 'fabric_spec') assert(fabricSpec.fabricName.length >= 2, 'Name the fabric in the specification.', 422);
      const sender = { id: req.user.id, role: req.user.role, name: req.user.name };
      const message = postMessage({
        store,
        io,
        notifier,
        conversation,
        sender,
        type,
        body,
        attachments,
        fabricSpec,
      });
      res.status(201).json({ message });
    }),
  );

  router.post(
    '/:id/read',
    asyncRoute((req, res) => {
      const { conversation } = load(req);
      const reads = { ...(conversation.reads || {}), [req.user.id]: new Date().toISOString() };
      store.update('conversations', conversation.id, { reads });
      io?.to(rooms.conversation(conversation.id)).emit('conversation:read', {
        conversationId: conversation.id,
        userId: req.user.id,
        at: reads[req.user.id],
      });
      res.json({ conversation: conversationView(store, store.get('conversations', conversation.id), req.user.id) });
    }),
  );

  return router;
}
