import { api, uploadFile } from '../api.js';
import {
  avatar,
  chip,
  confirmDialog,
  emptyState,
  esc,
  fmtDate,
  icon,
  kpi,
  money,
  openModal,
  progressBar,
  relative,
  statusChip,
  toast,
} from '../ui.js';

export async function renderOverview(root, ctx) {
  const data = await api.get('/dashboard');
  const { kpis, pipeline, upcomingMilestones, upcomingPayments, collections, conversations, recentOrders, designer } = data;
  const pending = designer.status !== 'active';

  root.innerHTML = `
    ${pending ? `<div class="banner warning" style="margin-bottom:18px">${icon('alert', 18)}<div class="grow"><strong>Your atelier is ${esc(designer.status)}.</strong> ${esc(designer.status === 'pending' ? 'The platform administrator is reviewing your application. You can build your portfolio and invite codes will activate on approval.' : 'Trading access is paused. Contact the platform team to resolve this.')}</div></div>` : ''}
    <div class="page-head">
      <div>
        <h2>${esc(designer.atelierName)}</h2>
        <p>${esc(designer.tagline || 'Your atelier at a glance')} · ${esc(designer.location || 'Location not set')}</p>
      </div>
      <div class="page-head-actions">
        <button class="btn ghost" data-action="new-client">${icon('users', 15)} Invite client</button>
        <button class="btn primary" data-action="new-order">${icon('plus', 15)} Open order</button>
      </div>
    </div>

    <div class="grid grid-4" style="margin-bottom:18px">
      ${kpi({ label: 'Active commissions', value: kpis.activeOrders, hint: kpis.atRiskOrders ? `${kpis.atRiskOrders} flagged at risk` : 'All on track', iconName: 'bag' })}
      ${kpi({ label: 'Collected revenue', value: money(kpis.paidCents), hint: `${money(kpis.outstandingCents)} outstanding`, iconName: 'chart', accent: true })}
      ${kpi({ label: 'Private clients', value: kpis.clients, hint: `${kpis.unreadMessages} unread messages`, iconName: 'users' })}
      ${kpi({ label: 'Portfolio pieces', value: kpis.publishedPieces, hint: 'Published to the marketplace', iconName: 'image' })}
    </div>

    <div class="split">
      <div class="stack">
        <div class="card">
          <div class="card-head">
            <div><h3>Production pipeline</h3><p>Where every commission sits today</p></div>
            <span class="chip chip-accent">${kpis.activeOrders} live</span>
          </div>
          <div class="card-body">
            <div class="pipeline">
              ${pipeline
                .filter((stage) => stage.count > 0 || stage.stage === 'production')
                .map(
                  (stage) => `<div class="pipeline-stage ${stage.count ? 'active' : ''}">
                    <strong>${stage.count}</strong>
                    <span>${esc(stage.label)}</span>
                  </div>`,
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div><h3>Live commissions</h3><p>Click through to the workflow guide</p></div>
            <button class="btn small ghost" data-action="all-orders">All orders ${icon('arrow-right', 13)}</button>
          </div>
          <div class="card-body tight">
            ${
              recentOrders.length
                ? `<div class="table-wrap"><table>
                    <thead><tr><th>Commission</th><th>Client</th><th>Stage</th><th>Delivery</th><th>Outstanding</th></tr></thead>
                    <tbody>${recentOrders
                      .map(
                        (order) => `<tr class="clickable" data-order="${esc(order.id)}">
                          <td class="cell-title"><strong>${esc(order.title)}</strong><small>${esc(order.code)}</small></td>
                          <td>${esc(order.client?.name || 'Client')}</td>
                          <td>${statusChip(order.status)}</td>
                          <td class="mono">${fmtDate(order.dueDate)}</td>
                          <td class="mono">${money(order.outstandingCents, order.currency)}</td>
                        </tr>`,
                      )
                      .join('')}</tbody>
                  </table></div>`
                : emptyState('No commissions yet', 'Open your first order or invite a client to begin.', 'bag')
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Payments to watch</h3><p>Scheduled instalments across active orders</p></div></div>
          <div class="card-body tight">
            ${
              upcomingPayments.length
                ? `<div class="list">${upcomingPayments
                    .map(
                      (payment) => `<div class="list-item">
                        <div class="grow">
                          <strong>${esc(payment.label)} · ${money(payment.amountCents, payment.currency)}</strong>
                          <small>${esc(payment.orderCode)} · ${esc(payment.clientName)} · due ${fmtDate(payment.dueDate)}</small>
                        </div>
                        <div class="end">${statusChip(payment.state)}</div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No outstanding instalments.</p>'
            }
          </div>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Next deadlines</h3><p>Milestone forecasts and collection dates</p></div></div>
          <div class="card-body tight">
            ${
              upcomingMilestones.length
                ? `<div class="list">${upcomingMilestones
                    .map(
                      (milestone) => `<div class="list-item">
                        <div class="grow">
                          <strong>${esc(milestone.label)}</strong>
                          <small>${esc(milestone.orderCode)} · ${esc(milestone.clientName)} · ${fmtDate(milestone.dueDate)}</small>
                        </div>
                        <div class="end">${statusChip(milestone.state)}</div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No active stage deadlines.</p>'
            }
            ${
              collections.length
                ? `<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:10px">
                    <div class="tiny muted" style="margin-bottom:6px">Collections</div>
                    ${collections
                      .map(
                        (collection) => `<div class="list-item">
                          <div class="grow"><strong>${esc(collection.name)}</strong><small>${esc(collection.season)} · ${collection.openOrders} open orders</small></div>
                          <div class="end">${collection.daysLeft < 0 ? `<span class="chip chip-danger">${Math.abs(collection.daysLeft)}d overdue</span>` : `<span class="chip chip-warning">${collection.daysLeft}d</span>`}</div>
                        </div>`,
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Studio conversations</h3><p>Realtime client channel</p></div><button class="icon-btn" data-action="all-messages">${icon('chat', 16)}</button></div>
          <div class="card-body tight">
            ${
              conversations.length
                ? `<div class="list">${conversations
                    .map(
                      (conversation) => `<div class="list-item">
                        ${avatar(conversation.client?.name || 'Client', '#a26769')}
                        <div class="grow">
                          <strong>${esc(conversation.client?.name || 'Client')}</strong>
                          <small>${esc(conversation.lastMessage?.body || conversation.lastMessagePreview || 'No messages yet')}</small>
                        </div>
                        <div class="end"><small>${esc(relative(conversation.lastMessageAt))}</small>${conversation.unread ? `<div class="nav-count" style="margin-top:4px">${conversation.unread}</div>` : ''}</div>
                      </div>`,
                    )
                    .join('')}</div>`
                : emptyState('Quiet studio', 'Invite a client to open a realtime conversation.', 'chat')
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Atelier code</h3><p>Clients join your house with this code</p></div></div>
          <div class="card-body">
            <div class="row">
              <span class="chip chip-accent mono" style="font-size:15px;padding:7px 12px;letter-spacing:.1em">${esc(designer.inviteCode || '—')}</span>
              <button class="btn small ghost" data-copy="${esc(designer.inviteCode || '')}">${icon('copy', 13)} Copy</button>
              <a class="btn small ghost" href="#/settings">${icon('sliders', 13)} Manage</a>
            </div>
            <p class="hint" style="margin-top:10px">Every client profile, measurement set and pattern is stored against your atelier tenant.</p>
          </div>
        </div>
      </div>
    </div>`;

  root.querySelectorAll('[data-order]').forEach((row) => row.addEventListener('click', () => ctx.navigate(`orders/${row.dataset.order}`)));
  root.querySelector('[data-action="all-orders"]')?.addEventListener('click', () => ctx.navigate('orders'));
  root.querySelector('[data-action="all-messages"]')?.addEventListener('click', () => ctx.navigate('messages'));
  root.querySelector('[data-action="new-client"]')?.addEventListener('click', () => inviteClient(ctx));
  root.querySelector('[data-action="new-order"]')?.addEventListener('click', () => ctx.navigate('orders'));
  root.querySelectorAll('[data-copy]').forEach((button) =>
    button.addEventListener('click', () => {
      navigator.clipboard?.writeText(button.dataset.copy);
      toast('Invite code copied.', 'success');
    }),
  );
}

export async function renderPortfolio(root, ctx) {
  const designerId = ctx.session.designer?.id;
  const { items } = await api.get(`/portfolio?designerId=${encodeURIComponent(designerId)}`);

  const grid = items.length
    ? `<div class="portfolio-grid">${items
        .map(
          (item) => `<article class="piece">
            <div class="piece-img">
              ${item.images?.[0] ? `<img src="${esc(item.images[0])}" alt="${esc(item.title)}" />` : `<div style="display:grid;place-items:center;height:100%;color:var(--muted)">${icon('image', 34)}</div>`}
              ${statusChip(item.status)}
            </div>
            <div class="piece-body">
              <div class="row" style="gap:6px"><span class="tag">${esc(item.category)}</span>${(item.tags || []).slice(0, 2).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}</div>
              <h4>${esc(item.title)}</h4>
              <p>${esc(item.description || 'No description yet.')}</p>
              <div class="piece-foot">
                <span class="mono" style="font-weight:600">${item.priceCents ? money(item.priceCents, item.currency) : 'Price on request'}</span>
                <div class="row" style="gap:5px">
                  <button class="btn small ghost" data-edit="${esc(item.id)}">${icon('sliders', 13)}</button>
                  <button class="btn small ghost" data-toggle="${esc(item.id)}">${item.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                  <button class="btn small danger" data-delete="${esc(item.id)}">${icon('close', 13)}</button>
                </div>
              </div>
            </div>
          </article>`,
        )
        .join('')}</div>`
    : emptyState('Your portfolio is empty', 'Publish the pieces that define your house. They appear on your public atelier page and in the marketplace.', 'image');

  root.innerHTML = `
    <div class="page-head">
      <div><h2>Portfolio</h2><p>${items.length} piece${items.length === 1 ? '' : 's'} in your archive · published pieces are visible to clients and the platform directory.</p></div>
      <div class="page-head-actions"><button class="btn primary" data-action="new-piece">${icon('plus', 15)} New piece</button></div>
    </div>
    ${grid}`;

  root.querySelector('[data-action="new-piece"]')?.addEventListener('click', () => pieceModal(null, ctx, root));
  root.querySelectorAll('[data-edit]').forEach((button) => {
    const item = items.find((entry) => entry.id === button.dataset.edit);
    button.addEventListener('click', () => pieceModal(item, ctx, root));
  });
  root.querySelectorAll('[data-toggle]').forEach((button) => {
    const item = items.find((entry) => entry.id === button.dataset.toggle);
    button.addEventListener('click', async () => {
      try {
        await api.patch(`/portfolio/${item.id}`, { status: item.status === 'published' ? 'draft' : 'published' });
        toast(item.status === 'published' ? 'Piece moved to draft.' : 'Piece published.', 'success');
        renderPortfolio(root, ctx);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      const confirmed = await confirmDialog({
        title: 'Remove this piece?',
        message: 'The portfolio entry and its images will be removed. This cannot be undone.',
        confirmLabel: 'Remove piece',
      });
      if (!confirmed) return;
      try {
        await api.delete(`/portfolio/${button.dataset.delete}`);
        toast('Piece removed.', 'success');
        renderPortfolio(root, ctx);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
}

function pieceModal(item, ctx, root) {
  const images = [...(item?.images || [])];
  const categories = ['Bridal', 'Eveningwear', 'Tailoring', 'Outerwear', 'Daywear', 'Accessories', 'Other'];
  openModal({
    title: item ? 'Edit portfolio piece' : 'Add a portfolio piece',
    description: item ? item.title : 'Upload lookbook imagery and publish when ready.',
    wide: true,
    submitLabel: item ? 'Save piece' : 'Create piece',
    body: `<div class="form-grid">
      <div class="field full"><label>Title</label><input name="title" type="text" value="${esc(item?.title || '')}" required /></div>
      <div class="field"><label>Category</label><select name="category">${categories.map((category) => `<option ${item?.category === category ? 'selected' : ''}>${category}</option>`).join('')}</select></div>
      <div class="field"><label>Price (USD, optional)</label><input name="price" type="number" min="0" step="10" value="${item?.priceCents ? item.priceCents / 100 : ''}" placeholder="4200" /></div>
      <div class="field full"><label>Description</label><textarea name="description">${esc(item?.description || '')}</textarea></div>
      <div class="field full"><label>Tags (comma separated)</label><input name="tags" type="text" value="${esc((item?.tags || []).join(', '))}" placeholder="bridal, corsetry, silk" /></div>
      <div class="field"><label>Status</label><select name="status"><option value="draft" ${item?.status === 'draft' ? 'selected' : ''}>Draft</option><option value="published" ${item?.status === 'published' ? 'selected' : ''}>Published</option></select></div>
      <div class="field full">
        <label>Lookbook images</label>
        <div class="row" style="gap:8px;align-items:center">
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-images multiple />
          <span class="hint">PNG, JPEG or WEBP · up to 4MB each</span>
        </div>
        <div class="attach-preview" data-image-preview style="margin-top:10px"></div>
      </div>
    </div>`,
    onMount: (overlay) => {
      const preview = overlay.querySelector('[data-image-preview]');
      const renderPreview = () => {
        preview.innerHTML = images
          .map(
            (url, index) => `<div class="thumb"><img src="${esc(url)}" alt="" /><button type="button" data-remove-image="${index}">×</button></div>`,
          )
          .join('');
        preview.querySelectorAll('[data-remove-image]').forEach((button) =>
          button.addEventListener('click', () => {
            images.splice(Number(button.dataset.removeImage), 1);
            renderPreview();
          }),
        );
      };
      overlay.querySelector('[data-images]').addEventListener('change', async (event) => {
        const files = [...(event.target.files || [])].slice(0, 6);
        event.target.value = '';
        for (const file of files) {
          try {
            const uploaded = await uploadFile(file);
            images.push(uploaded.url);
          } catch (error) {
            toast(error.message, 'error');
          }
        }
        renderPreview();
      });
      renderPreview();
    },
    onSubmit: async (data) => {
      const payload = {
        title: data.title,
        category: data.category,
        description: data.description,
        priceCents: data.price ? Math.round(Number(data.price) * 100) : 0,
        tags: String(data.tags || '')
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
        status: data.status,
        images,
      };
      if (item) await api.patch(`/portfolio/${item.id}`, payload);
      else await api.post('/portfolio', payload);
      toast(item ? 'Portfolio piece updated.' : 'Portfolio piece created.', 'success');
      renderPortfolio(root, ctx);
    },
  });
}

export async function renderClients(root, ctx) {
  const { clients } = await api.get('/clients');
  root.innerHTML = `
    <div class="page-head">
      <div><h2>Client book</h2><p>${clients.length} private client${clients.length === 1 ? '' : 's'} · measurements, bespoke patterns and fabric history.</p></div>
      <div class="page-head-actions"><button class="btn primary" data-action="invite">${icon('plus', 15)} Invite client</button></div>
    </div>
    <div class="card">
      <div class="card-body tight">
        ${
          clients.length
            ? `<div class="table-wrap"><table>
                <thead><tr><th>Client</th><th>Measurement sets</th><th>Patterns</th><th>Active orders</th><th>Joined</th><th></th></tr></thead>
                <tbody>${clients
                  .map(
                    (client) => `<tr class="clickable" data-client="${esc(client.id)}">
        <div class="row" style="gap:10px;flex-wrap:nowrap">${avatar(client.name, '#a26769')}<div class="cell-title"><strong>${esc(client.name)}</strong><small>${esc(client.email)}</small></div></div></td>
                      <td>${client.measurementCount} sets<br><small class="muted">${client.latestMeasurement ? `latest ${fmtDate(client.latestMeasurement.recordedAt)}` : '—'}</small></td>
                      <td>${client.patternCount}</td>
                      <td>${client.activeOrderCount} active<br><small class="muted">${client.orderCount} total</small></td>
                      <td class="mono">${fmtDate(client.joinedAt)}</td>
                      <td>${icon('chevron-right', 15)}</td>
                    </tr>`,
                  )
                  .join('')}</tbody>
              </table></div>`
            : emptyState('No clients yet', 'Invite a private client with their email. They will receive a temporary password and join your atelier.', 'users')
        }
      </div>
    </div>`;
  root.querySelector('[data-action="invite"]')?.addEventListener('click', () => inviteClient(ctx, root));
  root.querySelectorAll('[data-client]').forEach((row) => row.addEventListener('click', () => ctx.navigate(`clients/${row.dataset.client}`)));
}

function inviteClient(ctx, root) {
  openModal({
    title: 'Invite a private client',
    description: 'A client profile, measurement archive and conversation channel are created immediately.',
    submitLabel: 'Send invitation',
    body: `<div class="form-grid">
      <div class="field"><label>Full name</label><input name="name" type="text" required /></div>
      <div class="field"><label>Email</label><input name="email" type="email" required /></div>
      <div class="field"><label>Phone (optional)</label><input name="phone" type="text" /></div>
      <div class="field full"><label>Style preferences</label><textarea name="stylePreferences" placeholder="Minimal ivory bridal, sculptural necklines…"></textarea></div>
    </div>
    <p class="hint" style="margin-top:10px">The client signs in with the temporary password shown after sending. Ask them to change it in Settings.</p>`,
    onSubmit: async (data) => {
      const result = await api.post('/clients/invite', data);
      toast('Client profile created.', 'success');
      openModal({
        title: 'Client invited',
        description: `${result.client.name} can now sign in.`,
        hideSubmit: true,
        body: `<div class="banner info">${icon('shield', 16)}<div>
            <div class="tiny muted">Email</div><div class="mono" style="margin-bottom:8px">${esc(result.credentials.email)}</div>
            <div class="tiny muted">Temporary password</div><div class="mono" style="font-size:16px;letter-spacing:.06em">${esc(result.credentials.password)}</div>
          </div></div>
          <p class="hint" style="margin-top:12px">Share these credentials privately. The client should change the password after their first sign-in.</p>`,
      });
      if (root) renderClients(root, ctx);
      else ctx.navigate(`clients/${result.client.id}`);
    },
  });
}

export async function renderClientDetail(root, ctx, clientId) {
  const data = await api.get(`/clients/${clientId}`);
  const { client, orders, fabricLogs, conversationId } = data;
  const latest = client.measurements?.[0];
  const measurementHistory = client.measurements || [];
  const patterns = client.patterns || [];

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="row" style="gap:8px;margin-bottom:6px"><button class="btn small ghost" data-action="back">${icon('arrow-right', 14)} Client book</button>${statusChip(client.status)}</div>
        <h2>${esc(client.name)}</h2>
        <p>${esc(client.email)}${client.phone ? ` · ${esc(client.phone)}` : ''} · client since ${fmtDate(client.joinedAt)}</p>
      </div>
      <div class="page-head-actions">
        ${conversationId ? `<button class="btn" data-action="message">${icon('chat', 15)} Conversation</button>` : ''}
        <button class="btn ghost" data-action="add-measurement">${icon('ruler', 15)} New measurements</button>
        <button class="btn primary" data-action="new-pattern">${icon('scissors', 15)} New pattern</button>
      </div>
    </div>
    <div class="split">
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Measurement archive</h3><p>${measurementHistory.length} recorded set${measurementHistory.length === 1 ? '' : 's'} · latest ${latest ? fmtDate(latest.recordedAt) : 'none'}</p></div></div>
          <div class="card-body">
            ${
              latest
                ? `<div class="measurement-grid">${Object.entries(latest.values)
                    .map(([key, value]) => `<div><span>${esc(key)}</span><strong>${esc(value)}${latest.unit === 'in' ? '″' : ' cm'}</strong></div>`)
                    .join('')}</div>
                  ${latest.notes ? `<p class="hint" style="margin-top:10px">${esc(latest.notes)}</p>` : ''}`
                : '<p class="hint">No measurements yet.</p>'
            }
            <div class="timeline" style="margin-top:18px">
              ${measurementHistory
                .map(
                  (entry) => `<div class="timeline-item ${entry === latest ? 'highlight' : ''}">
                    <div class="timeline-dot"></div>
                    <div class="timeline-body">
                      <strong>${fmtDate(entry.recordedAt)} · ${Object.keys(entry.values).length} points (${esc(entry.unit)})</strong>
                      <small>${esc(entry.source === 'client' ? 'Submitted by client' : 'Recorded by atelier')}${entry.notes ? ` · ${esc(entry.notes)}` : ''}</small>
                    </div>
                  </div>`,
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Bespoke pattern archive</h3><p>Versioned blocks stored against this client</p></div><button class="btn small ghost" data-action="new-pattern">${icon('plus', 13)} Add</button></div>
          <div class="card-body tight">
            ${
              patterns.length
                ? `<div class="list">${patterns
                    .map(
                      (pattern) => `<div class="list-item">
                        <div class="grow">
                          <strong>${esc(pattern.name)} <span class="muted">v${pattern.version}</span></strong>
                          <small>${esc(pattern.garmentType)} · ${esc(pattern.baseSize || 'size not set')} · ease ${esc(pattern.ease || '—')} · allowance ${esc(pattern.seamAllowance || '—')}</small>
                          ${pattern.specNotes ? `<small style="display:block;margin-top:3px">${esc(pattern.specNotes)}</small>` : ''}
                        </div>
                        <div class="end">${statusChip(pattern.status)}<div style="margin-top:6px"><button class="btn small ghost" data-edit-pattern="${esc(pattern.id)}">Edit</button></div></div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No pattern data archived yet.</p>'
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Fabric specification log</h3><p>Structured entries shared in the studio conversation</p></div></div>
          <div class="card-body tight">
            ${
              fabricLogs.length
                ? `<div class="list">${fabricLogs
                    .map(
                      (log) => `<div class="list-item">
                        <div class="grow">
                          <strong>${esc(log.fabricSpec?.fabricName || 'Fabric')}</strong>
                          <small>${esc(log.fabricSpec?.composition || '')}${log.fabricSpec?.colorway ? ` · ${esc(log.fabricSpec.colorway)}` : ''}${log.fabricSpec?.supplier ? ` · ${esc(log.fabricSpec.supplier)}` : ''}</small>
                          ${log.fabricSpec?.notes ? `<small style="display:block;margin-top:3px">${esc(log.fabricSpec.notes)}</small>` : ''}
                        </div>
                        <div class="end"><small>${fmtDate(log.createdAt)}</small>${log.fabricSpec?.quantityMeters ? `<div class="tiny muted">${log.fabricSpec.quantityMeters} ${esc(log.fabricSpec.unit || 'm')}</div>` : ''}</div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No fabric specifications logged yet. Send one from the conversation.</p>'
            }
          </div>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Client profile</h3><p>${esc(client.email)}</p></div>${avatar(client.name, '#a26769')}</div>
          <div class="card-body">
            <div class="mini-stat"><span>Measurement sets</span><strong>${client.measurementCount}</strong></div>
            <div class="mini-stat"><span>Pattern versions</span><strong>${client.patternCount}</strong></div>
            <div class="mini-stat"><span>Orders</span><strong>${client.orderCount}</strong></div>
            <div class="mini-stat"><span>Active</span><strong>${client.activeOrderCount}</strong></div>
            <div style="margin-top:14px">
              <div class="tiny muted">Style direction</div>
              <p class="small" style="margin-top:4px">${esc(client.stylePreferences || 'No preferences captured yet.')}</p>
            </div>
            <div style="margin-top:12px">
              <div class="tiny muted">Atelier notes</div>
              <p class="small" style="margin-top:4px">${esc(client.notes || 'No private notes.')}</p>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Orders</h3><p>${orders.length} commission${orders.length === 1 ? '' : 's'}</p></div></div>
          <div class="card-body tight">
            ${
              orders.length
                ? `<div class="list">${orders
                    .map(
                      (order) => `<div class="list-item clickable" data-order="${esc(order.id)}">
                        <div class="grow"><strong>${esc(order.title)}</strong><small>${esc(order.code)} · ${fmtDate(order.dueDate)}</small></div>
                        <div class="end">${statusChip(order.status)}</div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No orders for this client yet.</p>'
            }
          </div>
        </div>
      </div>
    </div>`;

  root.querySelector('[data-action="back"]')?.addEventListener('click', () => ctx.navigate('clients'));
  root.querySelector('[data-action="message"]')?.addEventListener('click', () => ctx.navigate(`messages/${conversationId}`));
  root.querySelectorAll('[data-order]').forEach((row) => row.addEventListener('click', () => ctx.navigate(`orders/${row.dataset.order}`)));
  root.querySelectorAll('[data-action="add-measurement"]').forEach((button) =>
    button.addEventListener('click', () => measurementModal(client, async () => renderClientDetail(root, ctx, clientId))),
  );
  root.querySelectorAll('[data-action="new-pattern"]').forEach((button) =>
    button.addEventListener('click', () => patternModal(client, null, async () => renderClientDetail(root, ctx, clientId))),
  );
  root.querySelectorAll('[data-edit-pattern]').forEach((button) => {
    const pattern = patterns.find((entry) => entry.id === button.dataset.editPattern);
    button.addEventListener('click', () => patternModal(client, pattern, async () => renderClientDetail(root, ctx, clientId)));
  });
}

function measurementModal(client, reload) {
  const fields = ['bust', 'waist', 'hips', 'shoulder', 'sleeve', 'neck', 'backLength', 'height'];
  const latest = client.measurements?.[0]?.values || {};
  openModal({
    title: 'Record measurements',
    description: `${client.name} · append to the protected archive`,
    submitLabel: 'Save measurement set',
    body: `<div class="field" style="margin-bottom:12px"><label>Unit</label><select name="unit"><option value="cm">Centimetres</option><option value="in">Inches</option></select></div>
      <div class="form-grid">
        ${fields
          .map(
            (field) => `<div class="field"><label>${field.replace(/([A-Z])/g, ' $1')}</label><input name="${field}" type="number" min="0" max="400" step="0.1" value="${latest[field] ?? ''}" /></div>`,
          )
          .join('')}
        <div class="field full"><label>Notes</label><textarea name="notes" placeholder="Posture, fit corrections, garments worn during measuring…"></textarea></div>
      </div>
      <p class="hint" style="margin-top:10px">At least three measurements are required. The previous set is retained in history.</p>`,
    onSubmit: async (data) => {
      const values = {};
      for (const field of fields) {
        if (data[field] !== '' && data[field] !== undefined) values[field] = Number(data[field]);
      }
      await api.post(`/clients/${client.id}/measurements`, { unit: data.unit, values, notes: data.notes, source: 'atelier' });
      toast('Measurement set archived. The client has been notified.', 'success');
      await reload();
    },
  });
}

function patternModal(client, pattern, reload) {
  openModal({
    title: pattern ? 'Edit pattern record' : 'Archive a bespoke pattern',
    description: `${client.name} · pattern data is versioned per client`,
    submitLabel: pattern ? 'Save pattern' : 'Archive pattern',
    body: `<div class="form-grid">
      <div class="field full"><label>Pattern name</label><input name="name" type="text" value="${esc(pattern?.name || '')}" placeholder="Cecilia bodice block" required /></div>
      <div class="field"><label>Garment type</label><input name="garmentType" type="text" value="${esc(pattern?.garmentType || '')}" placeholder="Bridal gown" required /></div>
      <div class="field"><label>Base size</label><input name="baseSize" type="text" value="${esc(pattern?.baseSize || '')}" placeholder="EU 38" /></div>
      <div class="field"><label>Ease</label><input name="ease" type="text" value="${esc(pattern?.ease || '')}" placeholder="2cm bust, 1cm waist" /></div>
      <div class="field"><label>Seam allowance</label><input name="seamAllowance" type="text" value="${esc(pattern?.seamAllowance || '')}" placeholder="1.5cm" /></div>
      <div class="field"><label>Status</label><select name="status">
        <option value="draft" ${pattern?.status === 'draft' ? 'selected' : ''}>Draft</option>
        <option value="in_use" ${pattern?.status === 'in_use' ? 'selected' : ''}>In use</option>
        <option value="archived" ${pattern?.status === 'archived' ? 'selected' : ''}>Archived</option>
      </select></div>
      <div class="field full"><label>Pattern notes</label><textarea name="specNotes" placeholder="Darts, boning, toile corrections…">${esc(pattern?.specNotes || '')}</textarea></div>
    </div>`,
    onSubmit: async (data) => {
      if (pattern) await api.patch(`/clients/${client.id}/patterns/${pattern.id}`, data);
      else await api.post(`/clients/${client.id}/patterns`, data);
      toast(pattern ? 'Pattern record updated.' : 'Pattern version archived.', 'success');
      await reload();
    },
  });
}

export async function renderCollections(root, ctx) {
  const { collections } = await api.get('/collections');
  root.innerHTML = `
    <div class="page-head">
      <div><h2>Collections</h2><p>Every collection deadline feeds the automation engine and client reminders.</p></div>
      <div class="page-head-actions"><button class="btn primary" data-action="new-collection">${icon('plus', 15)} New collection</button></div>
    </div>
    ${
      collections.length
        ? `<div class="grid grid-3">${collections
            .map((collection) => {
              const tone = collection.daysLeft < 0 ? 'danger' : collection.daysLeft <= 7 ? 'warning' : 'neutral';
              return `<div class="card">
                <div class="card-head">
                  <div><h3>${esc(collection.name)}</h3><p>${esc(collection.season)} · ${esc(collection.status)}</p></div>
                  ${statusChip(collection.status)}
                </div>
                <div class="card-body">
                  <p class="small muted">${esc(collection.description || 'No description yet.')}</p>
                  <div class="mini-stat" style="margin-top:12px"><span>Production deadline</span><strong style="font-size:13px;font-family:var(--sans)">${fmtDate(collection.deadlineDate)}</strong></div>
                  <div class="mini-stat"><span>Launch</span><strong style="font-size:13px;font-family:var(--sans)">${fmtDate(collection.launchDate)}</strong></div>
                  <div class="mini-stat"><span>Open orders</span><strong>${collection.openOrders}</strong></div>
                  <div class="row" style="margin-top:12px;justify-content:space-between">
                    <span class="chip chip-${tone}">${collection.daysLeft < 0 ? `${Math.abs(collection.daysLeft)} days overdue` : `${collection.daysLeft} days to deadline`}</span>
                    <div class="row" style="gap:6px">
                      <button class="btn small ghost" data-edit="${esc(collection.id)}">${icon('sliders', 13)}</button>
                      <button class="btn small danger" data-delete="${esc(collection.id)}">${icon('close', 13)}</button>
                    </div>
                  </div>
                </div>
              </div>`;
            })
            .join('')}</div>`
        : `<div class="card"><div class="card-body">${emptyState('No collections planned', 'Create a collection to set a production deadline and coordinate linked orders.', 'layers')}</div></div>`
    }`;

  root.querySelector('[data-action="new-collection"]')?.addEventListener('click', () =>
    collectionModal(null, async () => renderCollections(root, ctx)),
  );
  root.querySelectorAll('[data-edit]').forEach((button) => {
    const collection = collections.find((entry) => entry.id === button.dataset.edit);
    button.addEventListener('click', () => collectionModal(collection, async () => renderCollections(root, ctx)));
  });
  root.querySelectorAll('[data-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      const confirmed = await confirmDialog({
        title: 'Delete this collection?',
        message: 'Collections linked to orders cannot be deleted. Reassign those orders first.',
        confirmLabel: 'Delete collection',
      });
      if (!confirmed) return;
      try {
        await api.delete(`/collections/${button.dataset.delete}`);
        toast('Collection deleted.', 'success');
        renderCollections(root, ctx);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
}

function collectionModal(collection, reload) {
  const deadline = collection?.deadlineDate || new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
  const launch = collection?.launchDate || new Date(Date.now() + 100 * 86400000).toISOString().slice(0, 10);
  openModal({
    title: collection ? 'Edit collection' : 'Plan a collection',
    description: 'Deadlines trigger automated warnings for you and every client with a linked order.',
    submitLabel: collection ? 'Save collection' : 'Create collection',
    body: `<div class="form-grid">
      <div class="field full"><label>Collection name</label><input name="name" type="text" value="${esc(collection?.name || '')}" placeholder="Atelier Noor · SS27 Bridal" required /></div>
      <div class="field"><label>Season</label><input name="season" type="text" value="${esc(collection?.season || 'SS27')}" required /></div>
      <div class="field"><label>Status</label><select name="status">
        <option value="planning" ${collection?.status === 'planning' ? 'selected' : ''}>Planning</option>
        <option value="production" ${collection?.status === 'production' ? 'selected' : ''}>Production</option>
        <option value="launched" ${collection?.status === 'launched' ? 'selected' : ''}>Launched</option>
        <option value="archived" ${collection?.status === 'archived' ? 'selected' : ''}>Archived</option>
      </select></div>
      <div class="field"><label>Production deadline</label><input name="deadlineDate" type="date" value="${deadline}" required /></div>
      <div class="field"><label>Launch date</label><input name="launchDate" type="date" value="${launch}" required /></div>
      <div class="field full"><label>Description</label><textarea name="description">${esc(collection?.description || '')}</textarea></div>
    </div>`,
    onSubmit: async (data) => {
      if (collection) await api.patch(`/collections/${collection.id}`, data);
      else await api.post('/collections', data);
      toast(collection ? 'Collection updated.' : 'Collection created. Automation reminders are live.', 'success');
      await reload();
    },
  });
}
