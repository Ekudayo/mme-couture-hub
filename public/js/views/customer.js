import { api } from '../api.js';
import {
  avatar,
  chip,
  emptyState,
  esc,
  fmtDate,
  icon,
  kpi,
  money,
  openModal,
  statusChip,
  toast,
} from '../ui.js';

export async function renderOverview(root, ctx) {
  const data = await api.get('/dashboard');
  const { kpis, orders, upcomingPayments, milestones, conversations, atelier } = data;

  root.innerHTML = `
    ${atelier ? `<div class="card" style="margin-bottom:18px;overflow:hidden">
      <div style="background:linear-gradient(120deg, ${esc(atelier.coverColor || '#7b1e2b')}, #211d19 85%);padding:24px 26px;color:#f8f1e5">
        <div class="row" style="justify-content:space-between;align-items:flex-start;gap:16px">
          <div>
            <span class="tiny" style="color:rgba(248,241,229,.6);letter-spacing:.2em">Your atelier</span>
            <h2 style="color:#fffaf2;font-size:32px;margin-top:4px">${esc(atelier.atelierName)}</h2>
            <p style="color:rgba(248,241,229,.7);font-size:13px;margin-top:3px">${esc(atelier.tagline || '')}${atelier.location ? ` · ${esc(atelier.location)}` : ''}</p>
            <div class="row" style="gap:6px;margin-top:12px">
              ${atelier.rating ? `<span class="chip" style="background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.18);color:#f3e8d4">★ ${atelier.rating} · ${atelier.reviewCount} reviews</span>` : ''}
              <span class="chip" style="background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.18);color:#f3e8d4">${atelier.portfolioCount} portfolio pieces</span>
            </div>
          </div>
          <div class="row" style="gap:8px">
            <button class="btn ghost" style="background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.2);color:#fff" data-action="atelier">View atelier</button>
            <button class="btn" style="background:#fff;border-color:#fff;color:#211d19" data-action="message">${icon('chat', 15)} Message</button>
          </div>
        </div>
      </div>
    </div>` : ''}

    <div class="grid grid-4" style="margin-bottom:18px">
      ${kpi({ label: 'Active commissions', value: kpis.activeOrders, hint: `${kpis.totalOrders} in your archive`, iconName: 'bag' })}
      ${kpi({ label: 'Next delivery', value: kpis.daysToNextDelivery === null ? '—' : `${kpis.daysToNextDelivery}d`, hint: 'Countdown to your next piece', iconName: 'calendar' })}
      ${kpi({ label: 'Outstanding balance', value: money(kpis.outstandingCents), hint: upcomingPayments.length ? `Next due ${fmtDate(upcomingPayments[0].dueDate)}` : 'Nothing scheduled', iconName: 'chart', accent: true })}
      ${kpi({ label: 'Unread messages', value: kpis.unreadMessages, hint: 'Direct line to your atelier', iconName: 'chat' })}
    </div>

    <div class="split">
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Your workflow right now</h3><p>Each stage carries the next steps for you and your atelier</p></div></div>
          <div class="card-body tight">
            ${
              milestones.length
                ? `<div class="list">${milestones
                    .map(
                      (milestone) => `<div class="list-item">
                        <div class="grow">
                          <strong>${esc(milestone.label)}${milestone.state === 'overdue' ? ' · overdue' : ''}</strong>
                          <small>${esc(milestone.orderTitle)} · forecast ${fmtDate(milestone.dueDate)}</small>
                        </div>
                        <div class="end">${statusChip(milestone.state)}<div style="margin-top:5px"><a class="btn small ghost" href="#/orders/${esc(milestone.orderId)}">Open</a></div></div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No active milestones. Open a commission to begin the workflow.</p>'
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Active commissions</h3><p>Track every stage and fitting</p></div><a class="btn small ghost" href="#/orders">All orders ${icon('arrow-right', 12)}</a></div>
          <div class="card-body tight">
            ${
              orders.length
                ? `<div class="table-wrap"><table>
                    <thead><tr><th>Commission</th><th>Stage</th><th>Delivery</th><th>Outstanding</th></tr></thead>
                    <tbody>${orders
                      .map(
                        (order) => `<tr class="clickable" data-order="${esc(order.id)}">
                          <td class="cell-title"><strong>${esc(order.title)}</strong><small>${esc(order.code)}</small></td>
                          <td>${statusChip(order.status)}</td>
                          <td class="mono">${fmtDate(order.dueDate)}</td>
                          <td class="mono">${money(order.outstandingCents, order.currency)}</td>
                        </tr>`,
                      )
                      .join('')}</tbody>
                  </table></div>`
                : emptyState('No commissions yet', 'Request your first piece from your atelier.', 'needle')
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Payment schedule</h3><p>Deposit · progress · balance</p></div></div>
          <div class="card-body tight">
            ${
              upcomingPayments.length
                ? `<div class="list">${upcomingPayments
                    .map(
                      (payment) => `<div class="list-item">
                        <div class="grow">
                          <strong>${esc(payment.label)} · ${money(payment.amountCents, payment.currency)}</strong>
                          <small>${esc(payment.orderCode)} · ${esc(payment.orderTitle)} · due ${fmtDate(payment.dueDate)}</small>
                        </div>
                        <div class="end">
                          ${statusChip(payment.state)}
                          <div style="margin-top:6px"><button class="btn small primary" data-settle="${esc(payment.orderId)}|${esc(payment.id)}">${payment.state === 'overdue' ? 'Settle now' : 'Pay'}</button></div>
                        </div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No outstanding payments. Your schedule is clear.</p>'
            }
          </div>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Your atelier line</h3><p>Realtime conversation, references and fabric logs</p></div></div>
          <div class="card-body tight">
            ${
              conversations.length
                ? `<div class="list">${conversations
                    .map(
                      (conversation) => `<div class="list-item clickable" data-conv="${esc(conversation.id)}">
                        ${avatar(conversation.designer?.atelierName || 'Atelier', '#7b1e2b')}
                        <div class="grow">
                          <strong>${esc(conversation.designer?.atelierName || 'Atelier')}</strong>
                          <small>${esc(conversation.lastMessage?.body || 'No messages yet')}</small>
                        </div>
                        <div class="end">${conversation.unread ? `<div class="nav-count">${conversation.unread}</div>` : ''}</div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">Your atelier conversation will appear here.</p>'
            }
            <button class="btn small ghost block" data-action="message" style="margin-top:10px">${icon('chat', 14)} Open conversations</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Your fit archive</h3><p>Measurements and bespoke patterns stay on file</p></div></div>
          <div class="card-body">
            <p class="small muted">Your atelier keeps a protected measurement history and versioned pattern blocks so future commissions start from a perfect fit.</p>
            <a class="btn small ghost block" href="#/profile" style="margin-top:12px">${icon('ruler', 14)} Open measurements & patterns</a>
          </div>
        </div>

        <div class="card flat" style="background:#fbf6ee">
          <div class="card-head"><div><h3>How the guide works</h3><p>Automated, not manual</p></div></div>
          <div class="card-body">
            <p class="small muted">Every commission moves through eleven couture stages. You receive a notification whenever the stage changes, a payment approaches and your delivery window nears.</p>
          </div>
        </div>
      </div>
    </div>`;

  root.querySelectorAll('[data-order]').forEach((row) => row.addEventListener('click', () => ctx.navigate(`orders/${row.dataset.order}`)));
  root.querySelectorAll('[data-conv]').forEach((row) => row.addEventListener('click', () => ctx.navigate(`messages/${row.dataset.conv}`)));
  root.querySelector('[data-action="message"]')?.addEventListener('click', () => ctx.navigate('messages'));
  root.querySelector('[data-action="atelier"]')?.addEventListener('click', () => ctx.navigate('atelier'));
  root.querySelectorAll('[data-settle]').forEach((button) => {
    button.addEventListener('click', async () => {
      const [orderId, paymentId] = button.dataset.settle.split('|');
      await settlePayment(orderId, paymentId, () => renderOverview(root, ctx));
    });
  });
}

async function settlePayment(orderId, paymentId, reload) {
  const { order } = await api.get(`/orders/${orderId}`);
  const payment = order.payments.find((entry) => entry.id === paymentId);
  if (!payment) return;
  openModal({
    title: `Settle ${payment.label}`,
    description: `${order.code} · ${order.title}`,
    submitLabel: `Pay ${money(payment.amountCents, order.currency)}`,
    body: `<div class="banner info">${icon('shield', 16)}<div><strong>Demo payment</strong><br><span class="small">This simulates a card settlement against ${money(payment.amountCents, order.currency)} due ${fmtDate(payment.dueDate)}. No real money moves.</span></div></div>
      <div class="field" style="margin-top:14px"><label>Payment method</label><select name="method"><option value="card">Card</option><option value="bank_transfer">Bank transfer</option></select></div>
      <div class="field" style="margin-top:10px"><label>Reference (optional)</label><input name="reference" type="text" placeholder="Card ending 4242" /></div>`,
    onSubmit: async (data) => {
      await api.post(`/orders/${orderId}/payments/${paymentId}/pay`, { method: data.method, reference: data.reference });
      toast('Payment recorded. Your atelier has been notified.', 'success');
      await reload();
    },
  });
}

export async function renderAtelier(root, ctx) {
  const designerId = ctx.session.designer?.id;
  if (!designerId) {
    root.innerHTML = emptyState('No atelier linked', 'Contact the platform team to connect your account.', 'needle');
    return;
  }
  const { designer, portfolio } = await api.get(`/designers/${designerId}`);

  root.innerHTML = `
    <div class="card" style="overflow:hidden;margin-bottom:18px">
      <div style="background:linear-gradient(120deg, ${esc(designer.coverColor || '#7b1e2b')}, #211d19 85%);padding:34px;color:#f8f1e5">
        <span class="tiny" style="color:rgba(248,241,229,.6);letter-spacing:.2em">${esc(designer.location || 'Independent atelier')}</span>
        <h2 style="color:#fffaf2;font-size:40px;margin-top:6px">${esc(designer.atelierName)}</h2>
        <p style="color:rgba(248,241,229,.72);max-width:620px;margin-top:6px;font-size:13.5px">${esc(designer.bio || designer.tagline || '')}</p>
        <div class="row" style="gap:6px;margin-top:16px">
          <span class="chip" style="background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.18);color:#f3e8d4">★ ${designer.rating || '—'} · ${designer.reviewCount} reviews</span>
          ${(designer.specialties || []).map((specialty) => `<span class="chip" style="background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.18);color:#f3e8d4">${esc(specialty)}</span>`).join('')}
        </div>
      </div>
      <div class="card-body">
        <div class="grid grid-4" style="gap:10px">
          <div class="mini-stat"><span>Founded</span><strong>${esc(designer.foundedYear || '—')}</strong></div>
          <div class="mini-stat"><span>Portfolio</span><strong>${designer.portfolioCount}</strong></div>
          <div class="mini-stat"><span>Clients</span><strong>${designer.clients}</strong></div>
          <div class="mini-stat"><span>Active orders</span><strong>${designer.activeOrders}</strong></div>
        </div>
        <div class="row" style="margin-top:14px"><button class="btn primary" data-action="message">${icon('chat', 15)} Start a conversation</button></div>
      </div>
    </div>
    <div class="page-head"><div><h2>Portfolio</h2><p>Published pieces from ${esc(designer.atelierName)}.</p></div></div>
    ${
      portfolio.length
        ? `<div class="portfolio-grid">${portfolio
            .filter((item) => item.status === 'published')
            .map(
              (item) => `<article class="piece">
                <div class="piece-img">${item.images?.[0] ? `<img src="${esc(item.images[0])}" alt="${esc(item.title)}" />` : `<div style="display:grid;place-items:center;height:100%;color:var(--muted)">${icon('image', 34)}</div>`}</div>
                <div class="piece-body">
                  <span class="tag">${esc(item.category)}</span>
                  <h4>${esc(item.title)}</h4>
                  <p>${esc(item.description || '')}</p>
                  <div class="piece-foot"><span class="mono" style="font-weight:600">${item.priceCents ? money(item.priceCents, item.currency) : 'On request'}</span></div>
                </div>
              </article>`,
            )
            .join('')}</div>`
        : `<div class="card"><div class="card-body">${emptyState('Portfolio coming soon', 'This atelier has not published pieces yet.', 'image')}</div></div>`
    }`;
  root.querySelector('[data-action="message"]')?.addEventListener('click', () => ctx.navigate('messages'));
}

export async function renderProfile(root, ctx) {
  const { clients } = await api.get('/clients');
  if (!clients.length) {
    root.innerHTML = `<div class="card"><div class="card-body">${emptyState('No client profile', 'Contact your atelier to link your fit archive.', 'ruler')}</div></div>`;
    return;
  }
  const summary = clients[0];
  const data = await api.get(`/clients/${summary.id}`);
  const { client, fabricLogs } = data;
  const latest = client.measurements?.[0];
  const history = client.measurements || [];
  const patterns = client.patterns || [];

  root.innerHTML = `
    <div class="page-head">
      <div><h2>Measurements & patterns</h2><p>${esc(client.name)} · ${esc(client.email)} · held securely by your atelier.</p></div>
      <div class="page-head-actions">
        <button class="btn ghost" data-action="message">${icon('chat', 15)} Ask your atelier</button>
        <button class="btn primary" data-action="add-measurement">${icon('ruler', 15)} Add measurements</button>
      </div>
    </div>
    <div class="split">
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Measurement history</h3><p>${history.length} set${history.length === 1 ? '' : 's'} on file</p></div></div>
          <div class="card-body">
            ${
              latest
                ? `<div class="measurement-grid">${Object.entries(latest.values)
                    .map(([key, value]) => `<div><span>${esc(key)}</span><strong>${esc(value)}${latest.unit === 'in' ? '″' : ' cm'}</strong></div>`)
                    .join('')}</div>
                  ${latest.notes ? `<p class="hint" style="margin-top:10px">${esc(latest.notes)}</p>` : ''}`
                : '<p class="hint">No measurements yet. Add your first set or ask your atelier to record one at a fitting.</p>'
            }
            <div class="timeline" style="margin-top:18px">
              ${history
                .map(
                  (entry) => `<div class="timeline-item ${entry === latest ? 'highlight' : ''}">
                    <div class="timeline-dot"></div>
                    <div class="timeline-body">
                      <strong>${fmtDate(entry.recordedAt)} · ${Object.keys(entry.values).length} points (${esc(entry.unit)})</strong>
                      <small>${esc(entry.source === 'client' ? 'Submitted by you' : 'Recorded by your atelier')}${entry.notes ? ` · ${esc(entry.notes)}` : ''}</small>
                    </div>
                  </div>`,
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Bespoke patterns</h3><p>Versioned blocks your atelier has archived</p></div></div>
          <div class="card-body tight">
            ${
              patterns.length
                ? `<div class="list">${patterns
                    .map(
                      (pattern) => `<div class="list-item">
                        <div class="grow">
                          <strong>${esc(pattern.name)} <span class="muted">v${pattern.version}</span></strong>
                          <small>${esc(pattern.garmentType)} · ${esc(pattern.baseSize || 'size not set')} · allowance ${esc(pattern.seamAllowance || '—')}</small>
                          ${pattern.specNotes ? `<small style="display:block;margin-top:3px">${esc(pattern.specNotes)}</small>` : ''}
                        </div>
                        <div class="end">${statusChip(pattern.status)}</div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No patterns archived yet. Your atelier will add them as the commission progresses.</p>'
            }
          </div>
        </div>
      </div>
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Your fit profile</h3><p>Shared with your atelier only</p></div></div>
          <div class="card-body">
            <div class="mini-stat"><span>Measurement sets</span><strong>${client.measurementCount}</strong></div>
            <div class="mini-stat"><span>Pattern versions</span><strong>${client.patternCount}</strong></div>
            <div class="mini-stat"><span>Orders</span><strong>${client.orderCount}</strong></div>
            <div style="margin-top:12px"><div class="tiny muted">Style direction</div><p class="small" style="margin-top:3px">${esc(client.stylePreferences || 'Tell your atelier about the silhouette and palette you love.')}</p></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Fabric specifications</h3><p>Logged against your commissions</p></div></div>
          <div class="card-body tight">
            ${
              fabricLogs.length
                ? `<div class="list">${fabricLogs
                    .map(
                      (log) => `<div class="list-item">
                        <div class="grow"><strong>${esc(log.fabricSpec?.fabricName || 'Fabric')}</strong><small>${esc(log.fabricSpec?.composition || '')}${log.fabricSpec?.colorway ? ` · ${esc(log.fabricSpec.colorway)}` : ''}</small></div>
                        <div class="end"><small>${fmtDate(log.createdAt)}</small></div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No fabric specifications shared yet.</p>'
            }
          </div>
        </div>
      </div>
    </div>`;

  root.querySelector('[data-action="message"]')?.addEventListener('click', () => ctx.navigate('messages'));
  root.querySelector('[data-action="add-measurement"]')?.addEventListener('click', () => {
    const fields = ['bust', 'waist', 'hips', 'shoulder', 'sleeve', 'neck', 'backLength', 'height'];
    const existing = client.measurements?.[0]?.values || {};
    openModal({
      title: 'Add your measurements',
      description: 'Your atelier is notified and the previous set is preserved.',
      submitLabel: 'Save measurements',
      body: `<div class="field" style="margin-bottom:12px"><label>Unit</label><select name="unit"><option value="cm">Centimetres</option><option value="in">Inches</option></select></div>
        <div class="form-grid">${fields
          .map(
            (field) => `<div class="field"><label>${field.replace(/([A-Z])/g, ' $1')}</label><input name="${field}" type="number" min="0" max="400" step="0.1" value="${existing[field] ?? ''}" /></div>`,
          )
          .join('')}
          <div class="field full"><label>Notes</label><textarea name="notes" placeholder="Anything your atelier should know about fit…"></textarea></div>
        </div>
        <p class="hint" style="margin-top:10px">At least three values are required.</p>`,
      onSubmit: async (formData) => {
        const values = {};
        fields.forEach((field) => {
          if (formData[field] !== '' && formData[field] !== undefined) values[field] = Number(formData[field]);
        });
        await api.post(`/clients/${client.id}/measurements`, { unit: formData.unit, values, notes: formData.notes, source: 'client' });
        toast('Measurements saved and shared with your atelier.', 'success');
        await renderProfile(root, ctx);
      },
    });
  });
}
