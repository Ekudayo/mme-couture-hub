let socket = null;

const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));

export function connectRealtime(token) {
  if (!window.io) {
    console.warn('[realtime] socket.io client not available');
    return null;
  }
  if (socket) socket.disconnect();
  socket = window.io('/', {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnectionDelay: 1200,
  });
  socket.on('connect', () => emit('realtime:status', { connected: true }));
  socket.on('disconnect', () => emit('realtime:status', { connected: false }));
  socket.on('notification:new', (notification) => emit('realtime:notification', notification));
  socket.on('message:new', (message) => emit('realtime:message', message));
  socket.on('conversation:activity', (activity) => emit('realtime:activity', activity));
  socket.on('conversation:read', (payload) => emit('realtime:read', payload));
  socket.on('order:updated', (order) => emit('realtime:order', order));
  socket.on('order:created', (order) => emit('realtime:order', order));
  socket.on('client:new', (client) => emit('realtime:client', client));
  socket.on('client:updated', (client) => emit('realtime:client', client));
  socket.on('notifications:read', (payload) => emit('realtime:notifications-read', payload));
  socket.on('typing', (payload) => emit('realtime:typing', payload));
  return socket;
}

export function disconnectRealtime() {
  if (socket) socket.disconnect();
  socket = null;
}

export function sendTyping(conversationId, typing) {
  socket?.emit('typing', { conversationId, typing });
}

export function subscribeConversation(conversationId) {
  socket?.emit('conversation:subscribe', { conversationId });
}
