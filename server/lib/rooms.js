export const rooms = {
  user: (userId) => `user:${userId}`,
  designer: (designerId) => `designer:${designerId}`,
  conversation: (conversationId) => `conv:${conversationId}`,
  admins: 'role:admin',
};
