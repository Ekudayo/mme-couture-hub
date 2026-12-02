import { Server } from 'socket.io';
import { verifyToken } from '../lib/auth.js';
import { rooms } from '../lib/rooms.js';

export function attachRealtime({ httpServer, store }) {
  const io = new Server(httpServer, {
    serveClient: true,
    cors: { origin: true, credentials: true },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return next(new Error('Authentication required'));
    const user = store.get('users', payload.sub);
    if (!user) return next(new Error('Session is no longer valid'));
    socket.data.user = user;
    next();
  });

  const canAccessConversation = (user, conversation) => {
    if (!conversation) return false;
    if (user.role === 'admin') return true;
    if (user.role === 'designer') return conversation.designerId === user.designerId;
    return conversation.customerUserId === user.id;
  };

  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.join(rooms.user(user.id));
    if (user.role === 'admin') socket.join(rooms.admins);
    if (user.role === 'designer') socket.join(rooms.designer(user.designerId));
    if (user.role !== 'admin') {
      const conversations = store.all(
        'conversations',
        (conversation) =>
          conversation.designerId === user.designerId &&
          (user.role === 'designer' || conversation.customerUserId === user.id),
      );
      for (const conversation of conversations) socket.join(rooms.conversation(conversation.id));
    }
    socket.emit('realtime:ready', { userId: user.id, role: user.role });

    socket.on('conversation:subscribe', ({ conversationId } = {}) => {
      const conversation = store.get('conversations', conversationId);
      if (canAccessConversation(user, conversation)) socket.join(rooms.conversation(conversationId));
    });

    socket.on('typing', ({ conversationId, typing } = {}) => {
      const conversation = store.get('conversations', conversationId);
      if (!canAccessConversation(user, conversation)) return;
      socket.to(rooms.conversation(conversationId)).emit('typing', {
        conversationId,
        userId: user.id,
        name: user.name,
        role: user.role,
        typing: Boolean(typing),
      });
    });
  });

  return io;
}
