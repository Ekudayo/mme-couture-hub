import { decorateOrder } from './workflow.js';

export function designerView(store, designer, { privateView = false } = {}) {
  if (!designer) return null;
  const owner = store.get('users', designer.userId);
  const portfolioCount = store.count('portfolio', (item) => item.designerId === designer.id && item.status === 'published');
  const activeOrders = store.count(
    'orders',
    (order) => order.designerId === designer.id && order.status !== 'completed' && order.status !== 'cancelled',
  );
  const clients = store.count('clients', (client) => client.designerId === designer.id);
  const view = {
    id: designer.id,
    atelierName: designer.atelierName,
    slug: designer.slug,
    tagline: designer.tagline,
    bio: designer.bio,
    location: designer.location,
    specialties: designer.specialties || [],
    status: designer.status,
    rating: designer.rating,
    reviewCount: designer.reviewCount || 0,
    foundedYear: designer.foundedYear,
    coverColor: designer.coverColor,
    website: designer.website || '',
    currency: designer.currency || 'USD',
    commissionRate: designer.commissionRate,
    portfolioCount,
    activeOrders,
    clients,
    createdAt: designer.createdAt,
    owner: owner ? { id: owner.id, name: owner.name, email: owner.email, avatarColor: owner.avatarColor } : null,
  };
  if (privateView) view.inviteCode = designer.inviteCode;
  return view;
}

export function clientView(store, client, { privateView = false } = {}) {
  if (!client) return null;
  const measurements = [...(client.measurements || [])].sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
  const patterns = [...(client.patterns || [])].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const orders = store.all(
    'orders',
    (order) => order.clientId === client.id && order.status !== 'cancelled',
  );
  const preview = {
    id: client.id,
    designerId: client.designerId,
    userId: client.userId,
    name: client.name,
    email: client.email,
    phone: client.phone,
    status: client.status,
    stylePreferences: client.stylePreferences,
    notes: privateView ? client.notes : undefined,
    joinedAt: client.joinedAt || client.createdAt,
    measurementCount: measurements.length,
    patternCount: patterns.length,
    orderCount: orders.length,
    activeOrderCount: orders.filter((order) => order.status !== 'completed').length,
    latestMeasurement: measurements[0] || null,
  };
  if (privateView) {
    preview.measurements = measurements;
    preview.patterns = patterns;
  }
  return preview;
}

export function orderView(store, order, now = new Date()) {
  if (!order) return null;
  const decorated = decorateOrder(order, now);
  const client = store.get('clients', order.clientId);
  const designer = store.get('designers', order.designerId);
  const conversation = store.find(
    'conversations',
    (row) => row.designerId === order.designerId && row.clientId === order.clientId,
  );
  return {
    ...decorated,
    client: client
      ? { id: client.id, name: client.name, email: client.email, phone: client.phone, userId: client.userId }
      : null,
    designer: designer
      ? { id: designer.id, atelierName: designer.atelierName, location: designer.location, status: designer.status, userId: designer.userId }
      : null,
    conversationId: conversation?.id || null,
  };
}

export function conversationView(store, conversation, viewerId) {
  if (!conversation) return null;
  const client = store.get('clients', conversation.clientId);
  const designer = store.get('designers', conversation.designerId);
  const messages = store
    .all('messages', (message) => message.conversationId === conversation.id)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const last = messages[messages.length - 1] || null;
  const readAt = conversation.reads?.[viewerId];
  const unread = messages.filter(
    (message) => message.senderUserId !== viewerId && (!readAt || message.createdAt > readAt),
  ).length;
  return {
    ...conversation,
    client: client ? { id: client.id, name: client.name, email: client.email, userId: client.userId } : null,
    designer: designer ? { id: designer.id, atelierName: designer.atelierName, userId: designer.userId } : null,
    lastMessage: last
      ? { type: last.type, body: last.body, senderName: last.senderName, createdAt: last.createdAt }
      : null,
    messageCount: messages.length,
    unread,
  };
}

export function money(cents, currency = 'USD') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format((cents || 0) / 100);
}

export function notificationView(notification) {
  return { ...notification, read: Boolean(notification.readAt) };
}
