import { rooms } from './rooms.js';

/**
 * Persists notifications and pushes them to the right socket rooms.
 * dedupeKey makes the automation engine idempotent: the same reminder is
 * never written twice for the same user.
 */
export class Notifier {
  constructor({ store, io }) {
    this.store = store;
    this.io = io;
  }

  send({
    userIds = [],
    designerIds = [],
    includeAdmins = false,
    type = 'system',
    title,
    body,
    link = null,
    meta = null,
    dedupeKey = null,
  }) {
    const targets = new Set(userIds.filter(Boolean));
    for (const designerId of designerIds) {
      const designer = this.store.get('designers', designerId);
      if (designer?.userId) targets.add(designer.userId);
    }
    if (includeAdmins) {
      for (const admin of this.store.all('users', (user) => user.role === 'admin')) targets.add(admin.id);
    }
    const created = [];
    for (const userId of targets) {
      if (dedupeKey && this.store.find('notifications', (row) => row.userId === userId && row.dedupeKey === dedupeKey)) {
        continue;
      }
      const notification = this.store.insert('notifications', {
        userId,
        designerId: meta?.designerId || null,
        type,
        title,
        body,
        link,
        meta,
        dedupeKey,
        readAt: null,
      });
      created.push(notification);
      this.io?.to(rooms.user(userId)).emit('notification:new', notification);
    }
    return created;
  }

  orderAudience(order) {
    return { userIds: [order.customerUserId], designerIds: [order.designerId] };
  }
}
