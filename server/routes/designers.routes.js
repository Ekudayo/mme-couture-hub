import crypto from 'node:crypto';
import express from 'express';
import { asyncRoute, conflict, notFound, forbidden } from '../lib/errors.js';
import { requireRole } from '../lib/auth.js';
import { oneOf, optionalStr, str } from '../lib/validate.js';
import { designerView } from '../lib/views.js';

const allowedStatuses = ['active', 'pending', 'suspended'];

export function createDesignersRouter({ store, notifier }) {
  const router = express.Router();

  router.get(
    '/',
    asyncRoute((req, res) => {
      const isAdmin = req.user.role === 'admin';
      const statusFilter = isAdmin && req.query.status ? oneOf(String(req.query.status), allowedStatuses, 'status') : null;
      const q = String(req.query.q || '').trim().toLowerCase();
      let designers = store.all('designers');
      if (!isAdmin) designers = designers.filter((designer) => designer.status === 'active');
      else if (statusFilter) designers = designers.filter((designer) => designer.status === statusFilter);
      if (q) {
        designers = designers.filter((designer) =>
          [designer.atelierName, designer.location, designer.tagline, ...(designer.specialties || [])]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(q)),
        );
      }
      designers.sort((a, b) => (b.rating || 0) - (a.rating || 0) || String(a.atelierName).localeCompare(String(b.atelierName)));
      res.json({ designers: designers.map((designer) => designerView(store, designer, { privateView: isAdmin })) });
    }),
  );

  router.get(
    '/me',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const designer = store.get('designers', req.actor.designerId);
      if (!designer) throw notFound('Atelier profile not found.');
      res.json({ designer: designerView(store, designer, { privateView: true }) });
    }),
  );

  router.patch(
    '/me',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const patch = {};
      if (req.body.atelierName) patch.atelierName = str(req.body.atelierName, { name: 'atelier name', min: 2, max: 90 });
      if (req.body.tagline !== undefined) patch.tagline = optionalStr(req.body.tagline, { name: 'tagline', max: 140 });
      if (req.body.bio !== undefined) patch.bio = optionalStr(req.body.bio, { name: 'bio', max: 2000 });
      if (req.body.location !== undefined) patch.location = optionalStr(req.body.location, { name: 'location', max: 120 });
      if (req.body.website !== undefined) patch.website = optionalStr(req.body.website, { name: 'website', max: 200 });
      if (req.body.coverColor) patch.coverColor = str(req.body.coverColor, { name: 'cover colour', min: 4, max: 9 });
      if (req.body.specialties !== undefined) {
        if (!Array.isArray(req.body.specialties)) throw conflict('Specialties must be a list.');
        patch.specialties = req.body.specialties.slice(0, 8).map((item) => String(item).trim().slice(0, 40)).filter(Boolean);
      }
      const designer = store.update('designers', req.actor.designerId, patch);
      res.json({ designer: designerView(store, designer, { privateView: true }) });
    }),
  );

  router.post(
    '/me/rotate-invite',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const designer = store.get('designers', req.actor.designerId);
      if (!designer) throw notFound('Atelier profile not found.');
      const code = `${String(designer.atelierName).replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase() || 'ATLR'}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const updated = store.update('designers', designer.id, { inviteCode: code });
      res.json({ inviteCode: updated.inviteCode });
    }),
  );

  router.get(
    '/:id',
    asyncRoute((req, res) => {
      const designer = store.get('designers', req.params.id);
      if (!designer) throw notFound('Atelier not found.');
      const isAdmin = req.user.role === 'admin';
      const isOwner = req.user.role === 'designer' && req.actor.designerId === designer.id;
      if (!isAdmin && !isOwner && designer.status !== 'active') throw forbidden('This atelier is not published yet.');
      const portfolio = store.all(
        'portfolio',
        (item) => item.designerId === designer.id && (isAdmin || isOwner ? true : item.status === 'published'),
      );
      const collections = store.all('collections', (collection) => collection.designerId === designer.id);
      res.json({
        designer: designerView(store, designer, { privateView: isAdmin || isOwner }),
        portfolio,
        collections: collections.filter((collection) => isAdmin || isOwner || collection.status !== 'archived'),
      });
    }),
  );

  router.post(
    '/:id/status',
    requireRole('admin'),
    asyncRoute((req, res) => {
      const designer = store.get('designers', req.params.id);
      if (!designer) throw notFound('Atelier not found.');
      const status = oneOf(String(req.body.status || ''), allowedStatuses, 'status');
      if (designer.status === status) throw conflict(`This atelier is already ${status}.`);
      const reason = optionalStr(req.body.reason, { name: 'reason', max: 400 });
      const statusHistory = [...(designer.statusHistory || []), { status, at: new Date().toISOString(), reason, actorId: req.user.id }];
      const updated = store.update('designers', designer.id, { status, statusHistory });
      notifier.send({
        userIds: [designer.userId],
        type: 'atelier_status',
        title:
          status === 'active'
            ? `${designer.atelierName} is approved`
            : status === 'suspended'
              ? `${designer.atelierName} has been suspended`
              : `${designer.atelierName} verification is pending`,
        body:
          status === 'active'
            ? 'Your atelier can now accept clients, publish portfolio pieces and receive commission requests.'
            : status === 'suspended'
              ? `Trading access is paused. ${reason || 'Contact the platform administrator for details.'}`
              : 'Your atelier profile is awaiting administrator review.',
        link: '#/overview',
        meta: { designerId: designer.id },
      });
      res.json({ designer: designerView(store, updated, { privateView: true }) });
    }),
  );

  return router;
}
