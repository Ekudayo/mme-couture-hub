import { rooms } from './rooms.js';

const previewFor = (message) => {
  if (message.type === 'image') return '📷 Style reference image';
  if (message.type === 'fabric_spec') {
    return `🧵 Fabric log · ${message.fabricSpec?.fabricName || 'Specification'}`;
  }
  if (message.type === 'milestone') return `⏱ Milestone · ${message.milestone?.label || 'Delivery update'}`;
  return message.body?.slice(0, 140) || '';
};

export function ensureConversation(store, { designerId, clientId, subject }) {
  const existing = store.find(
    'conversations',
    (conversation) => conversation.designerId === designerId && conversation.clientId === clientId,
  );
  if (existing) return existing;
  const client = store.get('clients', clientId);
  const designer = store.get('designers', designerId);
  const conversation = store.insert('conversations', {
    designerId,
    clientId,
    customerUserId: client?.userId || null,
    designerUserId: designer?.userId || null,
    subject: subject || `Bespoke commissions · ${client?.name || 'Client'}`,
    lastMessageAt: new Date().toISOString(),
    lastMessagePreview: 'Conversation opened',
    reads: {},
  });
  return conversation;
}

/**
 * Single write path for messages so REST, sockets and automation stay consistent.
 * `sender` may be { id, role, name } or the synthetic system sender.
 */
export function postMessage({
  store,
  io,
  notifier,
  conversation,
  sender,
  type = 'text',
  body = '',
  attachments = [],
  fabricSpec = null,
  milestone = null,
  orderId = null,
  notify = true,
}) {
  const isSystem = sender.role === 'system';
  const message = store.insert('messages', {
    conversationId: conversation.id,
    designerId: conversation.designerId,
    orderId: orderId || conversation.orderId || null,
    senderUserId: isSystem ? 'system' : sender.id,
    senderRole: sender.role,
    senderName: sender.name,
    type,
    body,
    attachments,
    fabricSpec,
    milestone,
  });

  store.update('conversations', conversation.id, {
    lastMessageAt: message.createdAt,
    lastMessagePreview: previewFor(message),
  });

  io?.to(rooms.conversation(conversation.id)).emit('message:new', message);
  io?.to(rooms.user(conversation.customerUserId)).emit('conversation:activity', {
    conversationId: conversation.id,
    preview: previewFor(message),
    at: message.createdAt,
  });
  io?.to(rooms.user(conversation.designerUserId)).emit('conversation:activity', {
    conversationId: conversation.id,
    preview: previewFor(message),
    at: message.createdAt,
  });

  if (notify && !isSystem) {
    const recipients = sender.role === 'designer'
      ? { userIds: [conversation.customerUserId] }
      : { designerIds: [conversation.designerId] };
    notifier?.send({
      ...recipients,
      type: 'message',
      title:
        type === 'fabric_spec'
          ? 'New fabric specification logged'
          : sender.role === 'designer'
            ? 'New message from your atelier'
            : `New message from ${sender.name}`,
      body: previewFor(message),
      link: `#/messages/${conversation.id}`,
      meta: { conversationId: conversation.id, designerId: conversation.designerId, orderId },
    });
  }

  return message;
}

export function systemSender() {
  return { id: 'system', role: 'system', name: 'Atelier Hub' };
}

export function postSystemMessage(options, body) {
  return postMessage({ ...options, sender: systemSender(), type: options.type || 'milestone', body, notify: false });
}
