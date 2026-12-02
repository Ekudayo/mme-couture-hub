import { rooms } from './rooms.js';

export function broadcastOrder(io, store, order, event = 'order:updated') {
  if (!io) return;
  const payload = {
    id: order.id,
    code: order.code,
    status: order.status,
    title: order.title,
    designerId: order.designerId,
    updatedAt: order.updatedAt,
  };
  io.to(rooms.designer(order.designerId)).emit(event, payload);
  io.to(rooms.user(order.customerUserId)).emit(event, payload);
  io.to(rooms.admins).emit(event, payload);
}
