import { api, uploadFile } from '../api.js';
import {
  avatar,
  chip,
  emptyState,
  esc,
  fmtDate,
  icon,
  openModal,
  relative,
  toast,
} from '../ui.js';
import { sendTyping, subscribeConversation } from '../realtime.js';

const typeIcon = {
  milestone: 'clock',
  fabric_spec: 'needle',
  image: 'image',
  text: 'chat',
};

export async function renderMessages(root, ctx) {
  const { conversations } = await api.get('/conversations');
  const currentUser = ctx.session.user;
  const isAdmin = ctx.role === 'admin';
  const isDesigner = ctx.role === 'designer';
  let activeId = ctx.conversationId || null;
  if (!activeId && conversations.length) activeId = conversations[0].id;
  if (activeId && !conversations.find((conversation) => conversation.id === activeId)) activeId = conversations[0]?.id || null;

  let thread = null;
  let pendingAttachments = [];
  let typingTimer = null;
  let hideTypingTimer = null;

  root.innerHTML = `
    <div class="msg-layout">
      <aside class="conv-pane">
        <header>
          <div class="spread">
            <h3>Conversations</h3>
            ${isDesigner ? `<button class="icon-btn" data-action="new-conversation" aria-label="New conversation">${icon('plus', 16)}</button>` : ''}
          </div>
          <p class="small muted" style="margin-top:3px">${isAdmin ? 'Read-only oversight across all ateliers.' : 'Realtime studio channel · reference images & fabric logs'}</p>
        </header>
        <div class="conv-list" data-conv-list></div>
      </aside>
      <section class="thread" data-thread></section>
    </div>`;

  const listEl = root.querySelector('[data-conv-list]');
  const threadEl = root.querySelector('[data-thread]');

  const otherPartyName = (conversation) =>
    isDesigner || isAdmin ? conversation.client?.name || 'Client' : conversation.designer?.atelierName || 'Atelier';

  const paintList = () => {
    if (!conversations.length) {
      listEl.innerHTML = emptyState(
        'No conversations',
        isDesigner ? 'Invite a client or open an order to start a studio conversation.' : 'Your atelier conversation will appear here.',
        'chat',
      );
      return;
    }
    listEl.innerHTML = conversations
      .map(
        (conversation) => `<div class="conv-item ${conversation.id === activeId ? 'active' : ''}" data-conv="${esc(conversation.id)}">
          ${avatar(otherPartyName(conversation), isDesigner || isAdmin ? '#a26769' : '#7b1e2b')}
          <div class="grow">
            <strong>${esc(otherPartyName(conversation))}</strong>
            <p>${esc(conversation.lastMessage?.body || conversation.subject || 'No messages yet')}</p>
          </div>
          <div class="conv-meta">
            ${esc(relative(conversation.lastMessageAt))}
            ${conversation.unread ? `<div class="nav-count">${conversation.unread > 9 ? '9+' : conversation.unread}</div>` : ''}
          </div>
        </div>`,
      )
      .join('');
    listEl.querySelectorAll('[data-conv]').forEach((item) => {
      item.addEventListener('click', () => {
        if (item.dataset.conv === activeId) return;
        ctx.navigate(`messages/${item.dataset.conv}`);
      });
    });
  };

  const scrollBottom = () => {
    const body = threadEl.querySelector('.thread-body');
    if (body) body.scrollTop = body.scrollHeight;
  };

  const paintThread = () => {
    if (!activeId) {
      threadEl.innerHTML = `<div style="display:grid;place-items:center;height:100%;padding:30px">
        ${emptyState('Select a conversation', 'Studio messages, reference images and fabric specifications live here.', 'chat')}
      </div>`;
      return;
    }
    if (!thread) {
      threadEl.innerHTML = '<div style="padding:30px" class="muted">Opening the channel…</div>';
      return;
    }
    const conversation = thread.conversation;
    const counterpart = isDesigner || isAdmin ? conversation.client : conversation.designer;
    const name = counterpart?.name || counterpart?.atelierName || 'Conversation';
    const order = thread.orders?.[0];
    threadEl.innerHTML = `
      <header class="thread-head">
        ${avatar(name, '#7b1e2b')}
        <div class="grow">
          <h3>${esc(name)}</h3>
          <p>${esc(conversation.subject || 'Atelier conversation')}</p>
        </div>
        ${order ? `<a class="btn small ghost" href="#/orders/${esc(order.id)}">${icon('bag', 14)} ${esc(order.code)}</a>` : ''}
        ${isDesigner && conversation.client ? `<a class="btn small ghost" href="#/clients/${esc(conversation.client.id)}">${icon('ruler', 14)} Client file</a>` : ''}
      </header>
      <div class="thread-body" data-thread-body>
        ${thread.messages.length ? thread.messages.map((message) => messageHtml(message, currentUser.id)).join('') : emptyState('A blank page', 'Send the first message to begin the commission conversation.', 'needle')}
      </div>
      ${
        isAdmin
          ? `<div class="composer"><div class="banner info">${icon('eye', 15)}<div>Administrator view · conversations are read-only for oversight and dispute resolution.</div></div></div>`
          : `<div class="composer">
              <div class="typing" data-typing></div>
              <div class="attach-preview" data-attachments></div>
              <textarea placeholder="Write to ${esc(isDesigner ? 'your client' : 'your atelier')}…" data-composer></textarea>
              <div class="composer-actions">
                <button class="icon-btn" data-action="attach-image" title="Attach a style reference image">${icon('image-plus', 17)}</button>
                <button class="btn small ghost" data-action="fabric-log">${icon('needle', 14)} Fabric log</button>
                <span class="grow"></span>
                <button class="btn primary small" data-action="send">${icon('send', 14)} Send</button>
              </div>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-file hidden />
            </div>`
      }`;

    const bodyEl = threadEl.querySelector('.thread-body');
    if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
    paintAttachments();
    bindComposer();
  };

  const paintAttachments = () => {
    const container = threadEl.querySelector('[data-attachments]');
    if (!container) return;
    container.innerHTML = pendingAttachments
      .map(
        (file, index) => `<div class="thumb">
          <img src="${esc(file.url)}" alt="${esc(file.name)}" />
          <button type="button" data-remove-attachment="${index}" aria-label="Remove">×</button>
        </div>`,
      )
      .join('');
    container.querySelectorAll('[data-remove-attachment]').forEach((button) => {
      button.addEventListener('click', () => {
        pendingAttachments.splice(Number(button.dataset.removeAttachment), 1);
        paintAttachments();
      });
    });
  };

  const appendMessage = (message) => {
    const bodyEl = threadEl.querySelector('[data-thread-body]');
    if (!bodyEl) {
      loadThread(activeId).catch(() => {});
      return;
    }
    if (bodyEl.querySelector(`[data-msg-id="${message.id}"]`)) return;
    const empty = bodyEl.querySelector('.empty');
    if (empty) bodyEl.innerHTML = '';
    bodyEl.insertAdjacentHTML('beforeend', messageHtml(message, currentUser.id));
    bodyEl.scrollTop = bodyEl.scrollHeight;
  };

  const loadThread = async (id) => {
    if (!id) return;
    thread = await api.get(`/conversations/${id}`);
    activeId = id;
    paintThread();
    subscribeConversation(id);
    try {
      await api.post(`/conversations/${id}/read`);
      const entry = conversations.find((conversation) => conversation.id === id);
      if (entry) entry.unread = 0;
      paintList();
      window.dispatchEvent(new CustomEvent('realtime:activity'));
    } catch {
      /* read receipts are best effort */
    }
  };

  const reloadAll = async () => {
    const data = await api.get('/conversations');
    conversations.splice(0, conversations.length, ...data.conversations);
    paintList();
    if (activeId) await loadThread(activeId);
  };

  const send = async () => {
    const textarea = threadEl.querySelector('[data-composer]');
    if (!textarea || !activeId) return;
    const body = textarea.value.trim();
    const isImage = pendingAttachments.length > 0;
    if (!body && !isImage) return;
    const sendButton = threadEl.querySelector('[data-action="send"]');
    if (sendButton) sendButton.disabled = true;
    try {
      const payload = {
        type: isImage ? 'image' : 'text',
        body,
        attachments: pendingAttachments,
      };
      const result = await api.post(`/conversations/${activeId}/messages`, payload);
      textarea.value = '';
      pendingAttachments = [];
      appendMessage(result.message);
      paintAttachments();
      sendTyping(activeId, false);
      await reloadAll();
      scrollBottom();
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      if (sendButton) sendButton.disabled = false;
    }
  };

  const bindComposer = () => {
    const textarea = threadEl.querySelector('[data-composer]');
    if (!textarea) return;
    textarea.addEventListener('input', () => {
      sendTyping(activeId, true);
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => sendTyping(activeId, false), 1400);
    });
    textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        send();
      }
    });
    threadEl.querySelector('[data-action="send"]')?.addEventListener('click', send);
    threadEl.querySelector('[data-action="attach-image"]')?.addEventListener('click', () => {
      threadEl.querySelector('[data-file]')?.click();
    });
    threadEl.querySelector('[data-file]')?.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      try {
        toast('Uploading reference image…', 'info');
        const uploaded = await uploadFile(file);
        pendingAttachments.push(uploaded);
        paintAttachments();
        toast('Reference attached. Add a note or send now.', 'success');
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    threadEl.querySelector('[data-action="fabric-log"]')?.addEventListener('click', () => fabricModal(activeId, reloadAll));
  };

  const newConversation = async () => {
    const { clients } = await api.get('/clients');
    if (!clients.length) {
      toast('Invite a client first, then start a conversation.', 'error');
      return;
    }
    openModal({
      title: 'Start a conversation',
      description: 'One channel per client, shared by every commission.',
      submitLabel: 'Open channel',
      body: `<div class="field"><label>Client</label><select name="clientId">${clients
        .map((client) => `<option value="${esc(client.id)}">${esc(client.name)} · ${esc(client.email)}</option>`)
        .join('')}</select></div>
        <div class="field" style="margin-top:12px"><label>Subject (optional)</label><input name="subject" type="text" placeholder="SS27 bridal commission" /></div>`,
      onSubmit: async (data) => {
        const result = await api.post('/conversations', { clientId: data.clientId, subject: data.subject });
        await reloadAll();
        ctx.navigate(`messages/${result.conversation.id}`);
      },
    });
  };

  root.querySelector('[data-action="new-conversation"]')?.addEventListener('click', () => {
    newConversation().catch((error) => toast(error.message, 'error'));
  });

  const onMessage = (event) => {
    const message = event.detail;
    if (!message?.conversationId) return;
    if (message.conversationId === activeId) {
      appendMessage(message);
      api.post(`/conversations/${activeId}/read`).catch(() => {});
    }
    const entry = conversations.find((conversation) => conversation.id === message.conversationId);
    if (entry) {
      entry.lastMessage = { body: message.body, senderName: message.senderName, createdAt: message.createdAt, type: message.type };
      entry.lastMessageAt = message.createdAt;
      if (message.conversationId !== activeId && message.senderUserId !== currentUser.id) entry.unread = (entry.unread || 0) + 1;
      paintList();
    }
  };
  const onTyping = (event) => {
    const payload = event.detail;
    if (!payload || payload.conversationId !== activeId || payload.userId === currentUser.id) return;
    const target = threadEl.querySelector('[data-typing]');
    if (!target) return;
    target.textContent = payload.typing ? `${payload.name} is typing…` : '';
    clearTimeout(hideTypingTimer);
    if (payload.typing) hideTypingTimer = setTimeout(() => (target.textContent = ''), 2600);
  };
  window.addEventListener('realtime:message', onMessage);
  window.addEventListener('realtime:typing', onTyping);

  paintList();
  if (activeId) {
    await loadThread(activeId);
  } else {
    paintThread();
  }

  return () => {
    window.removeEventListener('realtime:message', onMessage);
    window.removeEventListener('realtime:typing', onTyping);
    clearTimeout(typingTimer);
    clearTimeout(hideTypingTimer);
  };
}

function messageHtml(message, currentUserId) {
  const own = message.senderUserId === currentUserId;
  if (message.senderRole === 'system') {
    if (message.type === 'milestone') {
      const milestone = message.milestone || {};
      return `<div class="msg system" data-msg-id="${esc(message.id)}">
        <div class="msg-system-card">
          ${icon('clock', 18)}
          <div>
            <strong>${esc(milestone.label || 'Milestone')}</strong>
            ${milestone.dueDate ? `<div class="small">Forecast ${fmtDate(milestone.dueDate)}</div>` : ''}
            <div class="small">${esc(message.body)}</div>
            ${milestone.orderId ? `<a class="small" href="#/orders/${esc(milestone.orderId)}">Open ${esc(milestone.orderCode || 'order')} →</a>` : ''}
          </div>
        </div>
      </div>`;
    }
    return `<div class="msg system" data-msg-id="${esc(message.id)}">
      <div class="msg-system-card">${icon('sparkle', 16)}<div>${esc(message.body)}</div></div>
    </div>`;
  }

  return `<div class="msg ${own ? 'own' : ''}" data-msg-id="${esc(message.id)}">
    ${own ? '' : avatar(message.senderName, message.senderRole === 'designer' ? '#7b1e2b' : '#a26769')}
    <div class="msg-main">
      <div class="msg-meta">${esc(own ? 'You' : message.senderName)} · ${esc(relative(message.createdAt))}</div>
      ${message.fabricSpec ? fabricCard(message.fabricSpec) : ''}
      ${(message.attachments || []).map((file) => `<a href="${esc(file.url)}" target="_blank" rel="noreferrer"><img src="${esc(file.url)}" alt="${esc(file.name)}" /></a>`).join('')}
      ${message.body ? `<div class="bubble" style="${message.type === 'fabric_spec' ? 'margin-top:8px' : ''}">${esc(message.body).replace(/\n/g, '<br />')}</div>` : ''}
    </div>
  </div>`;
}

function fabricCard(spec) {
  const rows = [
    ['Fabric', spec.fabricName],
    ['Composition', spec.composition],
    ['Weight', spec.weightGsm ? `${spec.weightGsm} gsm` : ''],
    ['Colourway', spec.colorway],
    ['Supplier', spec.supplier],
    ['Quantity', spec.quantityMeters ? `${spec.quantityMeters} ${spec.unit || 'meters'}` : ''],
  ].filter(([, value]) => value);
  return `<div class="fabric-card">
    <header>${icon(typeIcon.fabric_spec, 13)} Fabric specification log</header>
    <dl class="fabric-body">${rows
      .map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`)
      .join('')}</dl>
    ${spec.notes ? `<p class="fabric-notes">${esc(spec.notes)}</p>` : ''}
  </div>`;
}

function fabricModal(conversationId, reload) {
  openModal({
    title: 'Log a fabric specification',
    description: 'Structured detail is stored against the client file and order conversation.',
    wide: true,
    submitLabel: 'Send specification',
    body: `<div class="form-grid">
      <div class="field full"><label>Fabric name</label><input name="fabricName" type="text" placeholder="Silk duchesse satin" required /></div>
      <div class="field"><label>Composition</label><input name="composition" type="text" placeholder="100% silk, 22 momme" /></div>
      <div class="field"><label>Colourway</label><input name="colorway" type="text" placeholder="Ivory 03" /></div>
      <div class="field"><label>Supplier</label><input name="supplier" type="text" placeholder="Maison Bucol, Lyon" /></div>
      <div class="field"><label>Weight (gsm)</label><input name="weightGsm" type="number" min="0" max="2000" placeholder="165" /></div>
      <div class="field"><label>Quantity</label><input name="quantityMeters" type="number" min="0" step="0.1" placeholder="7.5" /></div>
      <div class="field"><label>Unit</label><select name="unit"><option value="meters">Meters</option><option value="yards">Yards</option><option value="pieces">Pieces</option></select></div>
      <div class="field full"><label>Notes for the client</label><textarea name="notes" placeholder="Reserve extra for the train facing; press on reverse."></textarea></div>
    </div>`,
    onSubmit: async (data) => {
      await api.post(`/conversations/${conversationId}/messages`, {
        type: 'fabric_spec',
        body: '',
        fabricSpec: {
          fabricName: data.fabricName,
          composition: data.composition,
          colorway: data.colorway,
          supplier: data.supplier,
          weightGsm: data.weightGsm ? Number(data.weightGsm) : null,
          quantityMeters: data.quantityMeters ? Number(data.quantityMeters) : null,
          unit: data.unit,
          notes: data.notes,
        },
      });
      toast('Fabric specification logged in the channel.', 'success');
      await reload();
    },
  });
}
