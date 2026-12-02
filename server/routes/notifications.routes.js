import express from 'express';
import { asyncRoute, notFound } from '../lib/errors.js';
import { notificationView } from '../lib/views.js';

export function createNotificationsRouter({ store, io }) {
  const router = express.Router();

  router.get(
    '/',
    asyncRoute((req, res) => {
      let notifications = store
        .all('notifications', (notification) => notification.userId === req.user.id)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      if (req.query.unread === '1') notifications = notifications.filter((notification) => !notification.readAt);
      const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 100));
      const views = notifications.slice(0, limit).map(notificationView);
      res.json({
        notifications: views,
        unreadCount: notifications.filter((notification) => !notification.readAt).length,
      });
    }),
  );

  router.post(
    '/:id/read',
    asyncRoute((req, res) => {
      const notification = store.get('notifications', req.params.id);
      if (!notification || notification.userId !== req.user.id) throw notFound('Notification not found.');
      const updated = store.update('notifications', notification.id, { readAt: new Date().toISOString() });
      res.json({ notification: notificationView(updated) });
    }),
  );

  router.post(
    '/read-all',
    asyncRoute((req, res) => {
      const unread = store.all('notifications', (notification) => notification.userId === req.user.id && !notification.readAt);
      const readAt = new Date().toISOString();
      for (const notification of unread) store.update('notifications', notification.id, { readAt });
      io?.to(`user:${req.user.id}`).emit('notifications:read', { count: unread.length, at: readAt });
      res.json({ marked: unread.length });
    }),
  );

  return router;
}
