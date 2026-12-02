import crypto from 'node:crypto';
import express from 'express';
import { asyncRoute, notFound } from '../lib/errors.js';
import { assertDesignerScope, requireRole } from '../lib/auth.js';
import { int, oneOf, optionalStr, str } from '../lib/validate.js';

const categories = ['Bridal', 'Eveningwear', 'Tailoring', 'Outerwear', 'Daywear', 'Accessories', 'Other'];
const statuses = ['draft', 'published'];

const imageUrls = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 8)
    .map((item) => String(item))
    .filter((item) => item.startsWith('/uploads/') || item.startsWith('/media/'));
};

export function createPortfolioRouter({ store }) {
  const router = express.Router();

  router.get(
    '/',
    asyncRoute((req, res) => {
      const { role } = req.user;
      let items = store.all('portfolio');
      if (role === 'designer') {
        items = items.filter((item) => item.designerId === req.actor.designerId || item.status === 'published');
      } else if (role === 'customer') {
        items = items.filter((item) => item.designerId === req.actor.designerId && item.status === 'published');
      } else if (req.query.designerId) {
        items = items.filter((item) => item.designerId === req.query.designerId);
      }
      if (req.query.designerId) items = items.filter((item) => item.designerId === req.query.designerId);
      if (req.query.status) {
        const status = oneOf(String(req.query.status), statuses, 'status');
        items = items.filter((item) => item.status === status);
      }
      if (req.query.category) items = items.filter((item) => item.category === req.query.category);
      if (req.query.q) {
        const q = String(req.query.q).toLowerCase();
        items = items.filter((item) =>
          [item.title, item.description, ...(item.tags || [])].filter(Boolean).some((value) => String(value).toLowerCase().includes(q)),
        );
      }
      items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      const designerNames = {};
      for (const designer of store.all('designers')) designerNames[designer.id] = designer.atelierName;
      res.json({ items: items.map((item) => ({ ...item, designerName: designerNames[item.designerId] || 'Atelier' })) });
    }),
  );

  router.post(
    '/',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const portfolioId = `pf_${crypto.randomUUID().slice(0, 8)}`;
      const item = store.insert('portfolio', {
        id: portfolioId,
        designerId: req.actor.designerId,
        title: str(req.body.title, { name: 'title', min: 2, max: 140 }),
        description: optionalStr(req.body.description, { name: 'description', max: 1600 }),
        category: oneOf(req.body.category || 'Other', categories, 'category'),
        priceCents: req.body.priceCents === undefined || req.body.priceCents === '' ? 0 : int(req.body.priceCents, { name: 'price', min: 0, max: 100_000_000 }),
        currency: 'USD',
        images: imageUrls(req.body.images),
        tags: Array.isArray(req.body.tags) ? req.body.tags.slice(0, 8).map((tag) => String(tag).trim().slice(0, 24)).filter(Boolean) : [],
        status: oneOf(req.body.status || 'draft', statuses, 'status'),
      });
      res.status(201).json({ item });
    }),
  );

  const locate = (req) => {
    const item = store.get('portfolio', req.params.id);
    if (!item) throw notFound('Portfolio piece not found.');
    assertDesignerScope(req, item.designerId);
    return item;
  };

  router.patch(
    '/:id',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const existing = locate(req);
      const patch = {};
      if (req.body.title !== undefined) patch.title = str(req.body.title, { name: 'title', min: 2, max: 140 });
      if (req.body.description !== undefined) patch.description = optionalStr(req.body.description, { name: 'description', max: 1600 });
      if (req.body.category !== undefined) patch.category = oneOf(req.body.category, categories, 'category');
      if (req.body.priceCents !== undefined) patch.priceCents = int(req.body.priceCents, { name: 'price', min: 0, max: 100_000_000 });
      if (req.body.images !== undefined) patch.images = imageUrls(req.body.images);
      if (req.body.tags !== undefined) {
        patch.tags = Array.isArray(req.body.tags) ? req.body.tags.slice(0, 8).map((tag) => String(tag).trim().slice(0, 24)).filter(Boolean) : [];
      }
      if (req.body.status !== undefined) patch.status = oneOf(req.body.status, statuses, 'status');
      res.json({ item: store.update('portfolio', existing.id, patch) });
    }),
  );

  router.delete(
    '/:id',
    requireRole('designer'),
    asyncRoute((req, res) => {
      const existing = locate(req);
      store.remove('portfolio', existing.id);
      res.json({ deleted: true });
    }),
  );

  return router;
}
