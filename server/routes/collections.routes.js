import crypto from 'node:crypto';
import express from 'express';
import { asyncRoute, conflict, forbidden, notFound } from '../lib/errors.js';
import { requireRole } from '../lib/auth.js';
import { assert, isoDate, oneOf, optionalStr, required, str } from '../lib/validate.js';

const statuses = ['planning', 'production', 'launched', 'archived'];

export function createCollectionsRouter({ store }) {
  const router = express.Router();

  router.get(
    '/',
    asyncRoute((req, res) => {
      let collections = store.all('collections');
      if (req.user.role === 'designer') {
        collections = collections.filter((collection) => collection.designerId === req.actor.designerId);
      } else if (req.user.role === 'customer') {
        collections = collections.filter((collection) => collection.designerId === req.actor.designerId);
      } else if (req.query.designerId) {
        collections = collections.filter((collection) => collection.designerId === req.query.designerId);
      }
      if (req.query.status) {
        const status = oneOf(String(req.query.status), statuses, 'status');
        collections = collections.filter((collection) => collection.status === status);
      }
      const designerNames = Object.fromEntries(store.all('designers').map((designer) => [designer.id, designer.atelierName]));
      const today = new Date().toISOString().slice(0, 10);
      const views = collections
        .map((collection) => ({
          ...collection,
          designerName: designerNames[collection.designerId] || 'Atelier',
          openOrders: store.count(
            'orders',
            (order) => order.collectionId === collection.id && order.status !== 'cancelled' && order.status !== 'completed',
          ),
          daysLeft: Math.round(
            (new Date(`${collection.deadlineDate}T00:00:00.000Z`) - new Date(`${today}T00:00:00.000Z`)) / 86400000,
          ),
        }))
        .sort((a, b) => String(a.deadlineDate).localeCompare(String(b.deadlineDate)));
      res.json({ collections: views });
    }),
  );

  const validateWindow = (deadlineDate, launchDate) => {
    assert(launchDate >= deadlineDate, 'The launch date must fall on or after the production deadline.', 422);
  };

  router.post(
    '/',
    requireRole('designer'),
    asyncRoute((req, res) => {
      if (req.designer.status !== 'active') throw forbidden('Your atelier must be approved before planning collections.');
      required(req.body, ['name', 'season', 'deadlineDate', 'launchDate']);
      const deadlineDate = isoDate(req.body.deadlineDate, 'production deadline');
      const launchDate = isoDate(req.body.launchDate, 'launch date');
      validateWindow(deadlineDate, launchDate);
      const collection = store.insert('collections', {
        id: `col_${crypto.randomUUID().slice(0, 8)}`,
        designerId: req.actor.designerId,
        name: str(req.body.name, { name: 'collection name', min: 2, max: 120 }),
        season: str(req.body.season, { name: 'season', min: 2, max: 20 }),
        description: optionalStr(req.body.description, { name: 'description', max: 1200 }),
        status: oneOf(req.body.status || 'planning', statuses, 'status'),
        deadlineDate,
        launchDate,
      });
      res.status(201).json({ collection });
    }),
  );

  const locate = (req) => {
    const collection = store.get('collections', req.params.id);
    if (!collection) throw notFound('Collection not found.');
    if (req.user.role !== 'admin' && collection.designerId !== req.actor.designerId) throw forbidden('This collection belongs to another atelier.');
    return collection;
  };

  router.patch(
    '/:id',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const existing = locate(req);
      const patch = {};
      if (req.body.name !== undefined) patch.name = str(req.body.name, { name: 'collection name', min: 2, max: 120 });
      if (req.body.season !== undefined) patch.season = str(req.body.season, { name: 'season', min: 2, max: 20 });
      if (req.body.description !== undefined) patch.description = optionalStr(req.body.description, { name: 'description', max: 1200 });
      if (req.body.status !== undefined) patch.status = oneOf(req.body.status, statuses, 'status');
      const deadlineDate = req.body.deadlineDate !== undefined ? isoDate(req.body.deadlineDate, 'production deadline') : existing.deadlineDate;
      const launchDate = req.body.launchDate !== undefined ? isoDate(req.body.launchDate, 'launch date') : existing.launchDate;
      validateWindow(deadlineDate, launchDate);
      patch.deadlineDate = deadlineDate;
      patch.launchDate = launchDate;
      res.json({ collection: store.update('collections', existing.id, patch) });
    }),
  );

  router.delete(
    '/:id',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const existing = locate(req);
      const linked = store.count('orders', (order) => order.collectionId === existing.id);
      if (linked > 0) throw conflict(`This collection still has ${linked} linked order(s). Reassign them before deleting.`);
      store.remove('collections', existing.id);
      res.json({ deleted: true });
    }),
  );

  return router;
}
