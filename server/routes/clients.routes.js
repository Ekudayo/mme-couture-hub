import crypto from 'node:crypto';
import express from 'express';
import { ApiError, asyncRoute, conflict, forbidden, notFound } from '../lib/errors.js';
import { hashPassword, requireRole } from '../lib/auth.js';
import { ensureConversation, postMessage } from '../lib/messaging.js';
import { assert, email as validateEmail, int, optionalStr, required, str } from '../lib/validate.js';
import { clientView, conversationView, orderView } from '../lib/views.js';
import { rooms } from '../lib/rooms.js';

function sanitizeValues(values) {
  assert(values && typeof values === 'object' && !Array.isArray(values), 'Measurements must be an object of labels to values.', 422);
  const cleaned = {};
  for (const [key, value] of Object.entries(values).slice(0, 30)) {
    const label = String(key).replace(/[^a-zA-Z ]/g, '').trim().slice(0, 30);
    const numeric = Number(value);
    if (!label || !Number.isFinite(numeric) || numeric < 0 || numeric > 400) continue;
    cleaned[label] = Math.round(numeric * 10) / 10;
  }
  assert(Object.keys(cleaned).length >= 3, 'Provide at least three valid measurements.', 422);
  return cleaned;
}

const tempPassword = () => `${crypto.randomBytes(6).toString('base64url')}9!`;

export function createClientsRouter({ store, io, notifier }) {
  const router = express.Router();

  /**
   * Announces a changed client file (new measurements, pattern versions) to both
   * sides of the tenancy: every tab the atelier has open (`designer:<id>` rooms
   * are joined on connect) and the client's own tabs. Admins read client records
   * on demand, so they are not pushed the payload.
   */
  function announceClientUpdate(clientId) {
    const client = store.get('clients', clientId);
    if (!client) return;
    const payload = clientView(store, client, { privateView: true });
    io?.to(rooms.designer(client.designerId)).emit('client:updated', payload);
    if (client.userId) io?.to(rooms.user(client.userId)).emit('client:updated', payload);
  }

  const access = (req) => {
    const client = store.get('clients', req.params.id);
    if (!client) throw notFound('Client profile not found.');
    const isAdmin = req.user.role === 'admin';
    const isAtelier = req.user.role === 'designer' && client.designerId === req.actor.designerId;
    const isSelf = req.user.role === 'customer' && client.userId === req.user.id;
    if (!isAdmin && !isAtelier && !isSelf) throw forbidden('This client profile belongs to another atelier.');
    return { client, isAdmin, isAtelier, isSelf };
  };

  router.get(
    '/',
    asyncRoute((req, res) => {
      let clients;
      if (req.user.role === 'admin') {
        clients = store.all('clients', (client) => !req.query.designerId || client.designerId === req.query.designerId);
      } else if (req.user.role === 'designer') {
        clients = store.all('clients', (client) => client.designerId === req.actor.designerId);
      } else {
        clients = store.all('clients', (client) => client.userId === req.user.id);
      }
      const designerNames = {};
      for (const designer of store.all('designers')) designerNames[designer.id] = designer.atelierName;
      res.json({
        clients: clients.map((client) => ({
          ...clientView(store, client, { privateView: true }),
          designerName: designerNames[client.designerId] || 'Atelier',
        })),
      });
    }),
  );

  router.post(
    '/invite',
    requireRole('designer'),
    asyncRoute((req, res) => {
      required(req.body, ['name', 'email']);
      const name = str(req.body.name, { name: 'name', min: 2, max: 80 });
      const email = validateEmail(req.body.email);
      if (req.designer.status !== 'active') throw forbidden('Approve your atelier before inviting clients.');
      if (store.find('users', (user) => user.email === email)) throw conflict('An account already exists for this email address.');
      const password = tempPassword();
      const user = store.insert('users', {
        id: `usr_${crypto.randomUUID().slice(0, 8)}`,
        role: 'customer',
        name,
        email,
        passwordHash: hashPassword(password),
        phone: optionalStr(req.body.phone, { name: 'phone', max: 32 }),
        title: 'Private client',
        avatarColor: '#a26769',
        designerId: req.actor.designerId,
      });
      const client = store.insert('clients', {
        id: `cli_${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        designerId: req.actor.designerId,
        name,
        email,
        phone: user.phone,
        status: 'active',
        stylePreferences: optionalStr(req.body.stylePreferences, { name: 'style preferences', max: 800 }),
        notes: '',
        inviteCodeUsed: req.designer.inviteCode,
        joinedAt: new Date().toISOString(),
        measurements: [],
        patterns: [],
      });
      const conversation = ensureConversation(store, {
        designerId: req.actor.designerId,
        clientId: client.id,
        subject: `${req.designer.atelierName} · ${name}`,
      });
      postMessage({
        store,
        io,
        notifier,
        conversation,
        sender: { id: 'system', role: 'system', name: 'Atelier Hub' },
        body: `${name} was invited to ${req.designer.atelierName}. Share your event date, budget and inspiration to begin.`,
        notify: false,
      });
      res.status(201).json({ client: clientView(store, client, { privateView: true }), credentials: { email, password } });
    }),
  );

  router.get(
    '/:id',
    asyncRoute((req, res) => {
      const { client } = access(req);
      const conversation = store.find(
        'conversations',
        (row) => row.designerId === client.designerId && row.clientId === client.id,
      );
      const orders = store
        .all('orders', (order) => order.clientId === client.id)
        .map((order) => orderView(store, order))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      const fabricLogs = conversation
        ? store
            .all('messages', (message) => message.conversationId === conversation.id && message.type === 'fabric_spec')
            .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        : [];
      const designer = store.get('designers', client.designerId);
      res.json({
        client: clientView(store, client, { privateView: true }),
        orders,
        fabricLogs,
        conversationId: conversation?.id || null,
        designer: designer ? { id: designer.id, atelierName: designer.atelierName } : null,
      });
    }),
  );

  router.post(
    '/:id/measurements',
    asyncRoute((req, res) => {
      const { client, isAtelier, isSelf } = access(req);
      if (!isAtelier && !isSelf) throw forbidden('Only the atelier or the client can update measurements.');
      if (req.user.role === 'designer' && req.designer.status !== 'active') throw forbidden('Approve your atelier before updating records.');
      const unit = req.body.unit === 'in' ? 'in' : 'cm';
      const values = sanitizeValues(req.body.values);
      const notes = optionalStr(req.body.notes, { name: 'notes', max: 600 });
      const record = {
        id: `meas_${crypto.randomUUID().slice(0, 8)}`,
        recordedAt: new Date().toISOString(),
        unit,
        values,
        notes,
        source: isSelf ? 'client' : 'atelier',
        recordedBy: req.user.id,
      };
      const updated = store.update('clients', client.id, { measurements: [...(client.measurements || []), record] });

      if (isAtelier) {
        const conversation = ensureConversation(store, { designerId: client.designerId, clientId: client.id });
        notifier.send({
          userIds: [client.userId],
          type: 'measurement',
          title: 'New measurement record saved',
          body: `${req.user.name} saved a fresh measurement set for your profile. Review it in your client file.`,
          link: `#/clients/${client.id}`,
          meta: { designerId: client.designerId, clientId: client.id },
        });
        postMessage({
          store,
          io,
          notifier,
          conversation,
          sender: { id: req.user.id, role: req.user.role, name: req.user.name },
          type: 'text',
          body: `I've saved an updated measurement set (${Object.keys(values).length} points, ${unit}).`,
          notify: false,
        });
      } else {
        notifier.send({
          designerIds: [client.designerId],
          type: 'measurement',
          title: `Measurements updated · ${client.name}`,
          body: `${client.name} submitted a new measurement set with ${Object.keys(values).length} points.`,
          link: `#/clients/${client.id}`,
          meta: { designerId: client.designerId, clientId: client.id },
        });
      }
      announceClientUpdate(client.id);
      res.status(201).json({ client: clientView(store, updated, { privateView: true }), measurement: record });
    }),
  );

  router.post(
    '/:id/patterns',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const { client } = access(req);
      required(req.body, ['name', 'garmentType']);
      const patterns = client.patterns || [];
      const latestVersion = patterns.reduce((max, pattern) => Math.max(max, Number(pattern.version) || 0), 0);
      const pattern = {
        id: `pat_${crypto.randomUUID().slice(0, 8)}`,
        name: str(req.body.name, { name: 'pattern name', min: 2, max: 140 }),
        garmentType: str(req.body.garmentType, { name: 'garment type', min: 2, max: 80 }),
        version: req.body.version ? int(req.body.version, { name: 'version', min: 1, max: 99 }) : latestVersion + 1,
        baseSize: optionalStr(req.body.baseSize, { name: 'base size', max: 30 }),
        ease: optionalStr(req.body.ease, { name: 'ease', max: 120 }),
        seamAllowance: optionalStr(req.body.seamAllowance, { name: 'seam allowance', max: 60 }),
        status: ['draft', 'in_use', 'archived'].includes(req.body.status) ? req.body.status : 'draft',
        specNotes: optionalStr(req.body.specNotes, { name: 'pattern notes', max: 2000 }),
        measurementsId: req.body.measurementsId || client.measurements?.[0]?.id || null,
        files: Array.isArray(req.body.files)
          ? req.body.files.slice(0, 6).map((file) => ({ name: String(file.name || 'pattern-file').slice(0, 120), url: String(file.url || ''), kind: 'pattern' })).filter((file) => file.url)
          : [],
        createdAt: new Date().toISOString(),
      };
      const updated = store.update('clients', client.id, { patterns: [...patterns, pattern] });
      announceClientUpdate(client.id);
      notifier.send({
        userIds: [client.userId],
        type: 'pattern',
        title: 'Bespoke pattern updated',
        body: `${req.user.name} archived "${pattern.name}" v${pattern.version} against your client file.`,
        link: `#/clients/${client.id}`,
        meta: { designerId: client.designerId, clientId: client.id },
      });
      res.status(201).json({ client: clientView(store, updated, { privateView: true }), pattern });
    }),
  );

  router.patch(
    '/:id/patterns/:patternId',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const { client } = access(req);
      const patterns = client.patterns || [];
      const index = patterns.findIndex((pattern) => pattern.id === req.params.patternId);
      if (index === -1) throw notFound('Pattern record not found.');
      const patch = {};
      if (req.body.name !== undefined) patch.name = str(req.body.name, { name: 'pattern name', min: 2, max: 140 });
      if (req.body.garmentType !== undefined) patch.garmentType = str(req.body.garmentType, { name: 'garment type', min: 2, max: 80 });
      if (req.body.baseSize !== undefined) patch.baseSize = optionalStr(req.body.baseSize, { name: 'base size', max: 30 });
      if (req.body.ease !== undefined) patch.ease = optionalStr(req.body.ease, { name: 'ease', max: 120 });
      if (req.body.seamAllowance !== undefined) patch.seamAllowance = optionalStr(req.body.seamAllowance, { name: 'seam allowance', max: 60 });
      if (req.body.specNotes !== undefined) patch.specNotes = optionalStr(req.body.specNotes, { name: 'pattern notes', max: 2000 });
      if (req.body.status !== undefined) {
        assert(['draft', 'in_use', 'archived'].includes(req.body.status), 'Unknown pattern status.', 422);
        patch.status = req.body.status;
      }
      patterns[index] = { ...patterns[index], ...patch, updatedAt: new Date().toISOString() };
      const updated = store.update('clients', client.id, { patterns });
      announceClientUpdate(client.id);
      res.json({ client: clientView(store, updated, { privateView: true }), pattern: patterns[index] });
    }),
  );

  router.get(
    '/:id/conversation',
    asyncRoute((req, res) => {
      const { client } = access(req);
      const conversation = ensureConversation(store, { designerId: client.designerId, clientId: client.id });
      res.json({ conversation: conversationView(store, conversation, req.user.id) });
    }),
  );

  return router;
}
