import { api } from '../api.js';
import {
  avatar,
  chip,
  confirmDialog,
  emptyState,
  esc,
  fmtDate,
  icon,
  money,
  openModal,
  progressBar,
  statusChip,
  toast,
} from '../ui.js';

const stageOrder = [
  'inquiry',
  'consultation',
  'design_approval',
  'fabric_sourcing',
  'pattern_making',
  'production',
  'fitting',
  'finishing',
  'ready',
  'delivered',
  'completed',
];

const terminal = new Set(['completed', 'cancelled']);

function dueHint(order) {
  if (order.daysToDelivery === null || order.daysToDelivery === undefined) return '';
  if (terminal.has(order.status)) return order.status === 'completed' ? 'Completed' : 'Cancelled';
  if (order.daysToDelivery < 0) return `${Math.abs(order.daysToDelivery)}d overdue`;
  if (order.daysToDelivery === 0) return 'Due today';
  return `${order.daysToDelivery}d to delivery`;
}

export async function renderOrders(root, ctx) {
  const { orders } = await api.get('/orders');
  let state = { q: '', status: '', health: 'all' };
  const isAdmin = ctx.role === 'admin';
  const isDesigner = ctx.role === 'designer';
  const canCreate = isDesigner || ctx.role === 'customer';

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h2>${isAdmin ? 'Every commission on the platform' : isDesigner ? 'Your commission book' : 'Your commissions'}</h2>
        <p>${isAdmin ? 'Monitor stage progression, payment exposure and delivery risk across all ateliers.' : 'Every stage, payment and milestone is tracked automatically.'}</p>
      </div>
      <div class="page-head-actions">
        ${canCreate ? `<button class="btn primary" data-action="new-order">${icon('plus', 15)} ${isDesigner ? 'Open order' : 'Request commission'}</button>` : ''}
      </div>
    </div>
    <div class="card">
      <div class="card-head">
        <div class="row" style="gap:8px;flex:1">
          <div class="field" style="max-width:280px;flex:1">
            <input type="search" placeholder="Search order, client or atelier…" data-filter="q" />
          </div>
          <select data-filter="status" style="max-width:190px">
            <option value="">All stages</option>
            ${stageOrder.map((stage) => `<option value="${stage}">${esc(stage.replace(/_/g, ' '))}</option>`).join('')}
            <option value="cancelled">Cancelled</option>
          </select>
          <select data-filter="health" style="max-width:170px">
            <option value="all">All health</option>
            <option value="at_risk">At risk</option>
            <option value="due_soon">Due soon</option>
            <option value="on_track">On track</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        <span class="chip chip-plain" data-count>${orders.length} orders</span>
      </div>
      <div class="card-body tight" data-region></div>
    </div>`;

  const region = root.querySelector('[data-region]');
  const countChip = root.querySelector('[data-count]');

  const paint = () => {
    const filtered = orders.filter((order) => {
      if (state.status && order.status !== state.status) return false;
      if (state.health !== 'all' && order.health !== state.health) return false;
      if (state.q) {
        const haystack = [order.code, order.title, order.client?.name, order.designer?.atelierName]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(state.q.toLowerCase())) return false;
      }
      return true;
    });
    countChip.textContent = `${filtered.length} order${filtered.length === 1 ? '' : 's'}`;
    if (!filtered.length) {
      region.innerHTML = emptyState('No orders match', 'Adjust the filters or open a new commission to get started.', 'bag');
      return;
    }
    region.innerHTML = `<div class="table-wrap"><table>
      <thead><tr>
        <th>Commission</th>
        ${isAdmin || ctx.role === 'customer' ? '<th>Atelier</th>' : ''}
        ${ctx.role === 'designer' || isAdmin ? '<th>Client</th>' : ''}
        <th>Stage</th>
        <th>Delivery</th>
        <th>Value</th>
        <th>Health</th>
        <th></th>
      </tr></thead>
      <tbody>
        ${filtered
          .map(
            (order) => `<tr class="clickable" data-order="${esc(order.id)}">
              <td class="cell-title"><strong>${esc(order.title)}</strong><small>${esc(order.code)} · ${esc(order.garmentType || 'Bespoke')}</small></td>
              ${isAdmin || ctx.role === 'customer' ? `<td>${esc(order.designer?.atelierName || 'Atelier')}<br><small class="muted">${esc(order.designer?.location || '')}</small></td>` : ''}
              ${ctx.role === 'designer' || isAdmin ? `<td>${esc(order.client?.name || 'Client')}<br><small class="muted">${esc(order.client?.email || '')}</small></td>` : ''}
              <td>${statusChip(order.status)}<div style="margin-top:7px;max-width:150px">${progressBar(order.progress)}</div></td>
              <td class="mono">${fmtDate(order.dueDate)}<br><small class="muted">${esc(dueHint(order))}</small></td>
              <td class="mono">${money(order.amountCents, order.currency)}<br><small class="muted">${money(order.outstandingCents, order.currency)} outstanding</small></td>
              <td>${statusChip(order.health)}</td>
              <td>${icon('chevron-right', 15)}</td>
            </tr>`,
          )
          .join('')}
      </tbody>
    </table></div>`;
    region.querySelectorAll('[data-order]').forEach((row) => {
      row.addEventListener('click', () => ctx.navigate(`orders/${row.dataset.order}`));
    });
  };

  root.querySelectorAll('[data-filter]').forEach((input) => {
    const eventName = input.tagName === 'SELECT' ? 'change' : 'input';
    input.addEventListener(eventName, () => {
      state[input.dataset.filter] = input.value;
      paint();
    });
  });
  root.querySelector('[data-action="new-order"]')?.addEventListener('click', async () => {
    try {
      await openNewOrder(ctx);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  paint();
}

async function openNewOrder(ctx) {
  const isDesigner = ctx.role === 'designer';
  let clients = [];
  let collections = [];
  if (isDesigner) {
    const [clientData, collectionData] = await Promise.all([api.get('/clients'), api.get('/collections')]);
    clients = clientData.clients;
    collections = collectionData.collections.filter((collection) => collection.status !== 'archived');
    if (!clients.length) {
      toast('Invite a client before opening your first order.', 'error');
      ctx.navigate('clients');
      return;
    }
  }
  const defaultDue = new Date(Date.now() + 35 * 86400000).toISOString().slice(0, 10);
  openModal({
    title: isDesigner ? 'Open a commission' : 'Request a commission',
    description: isDesigner
      ? 'The workflow, deposit schedule and milestone forecasts are generated automatically.'
      : `Sent directly to ${ctx.session.designer?.atelierName || 'your atelier'} with your measurement file attached.`,
    wide: true,
    submitLabel: isDesigner ? 'Open order' : 'Send request',
    body: `
      <div class="form-grid">
        ${
          isDesigner
            ? `<div class="field full"><label>Client</label><select name="clientId" required>${clients
                .map((client) => `<option value="${esc(client.id)}">${esc(client.name)} · ${esc(client.email)}</option>`)
                .join('')}</select></div>`
            : ''
        }
        <div class="field full"><label>Commission title</label><input name="title" type="text" placeholder="Silk duchesse wedding gown" required /></div>
        <div class="field"><label>Garment type</label><input name="garmentType" type="text" placeholder="Bridal gown" /></div>
        <div class="field"><label>${isDesigner ? 'Order value (USD)' : 'Budget (USD)'}</label><input name="amount" type="number" min="50" step="50" placeholder="4200" required /></div>
        <div class="field"><label>Delivery date</label><input name="dueDate" type="date" value="${defaultDue}" required /></div>
        ${
          isDesigner
            ? `<div class="field"><label>Deposit %</label><input name="depositPercent" type="number" min="10" max="90" value="40" /></div>
               <div class="field"><label>Priority</label><select name="priority"><option value="standard">Standard</option><option value="rush">Rush</option></select></div>
               <div class="field full"><label>Collection (optional)</label><select name="collectionId"><option value="">Not linked</option>${collections
                 .map((collection) => `<option value="${esc(collection.id)}">${esc(collection.name)}</option>`)
                 .join('')}</select></div>`
            : ''
        }
        <div class="field full"><label>Brief</label><textarea name="description" placeholder="Silhouette, occasion, fabric preferences, inspiration references…"></textarea></div>
        ${
          isDesigner
            ? ''
            : `<div class="field full"><label>Delivery address</label><input name="deliveryAddress" type="text" placeholder="Street, city, postcode" /></div>`
        }
      </div>
      <p class="hint" style="margin-top:10px">A three-instalment payment plan (deposit 40% · progress 30% · balance 30%) and an eleven-stage workflow guide are created with the order.</p>`,
    onSubmit: async (data) => {
      const amount = Math.round(Number(data.amount) * 100);
      if (!Number.isFinite(amount) || amount < 5000) throw new Error('Enter an order value of at least $50.');
      const payload = isDesigner
        ? {
            clientId: data.clientId,
            title: data.title,
            garmentType: data.garmentType,
            amountCents: amount,
            dueDate: data.dueDate,
            depositPercent: Number(data.depositPercent) || 40,
            priority: data.priority,
            collectionId: data.collectionId || null,
            description: data.description,
          }
        : {
            title: data.title,
            garmentType: data.garmentType,
            budgetCents: amount,
            dueDate: data.dueDate,
            description: data.description,
            deliveryAddress: data.deliveryAddress,
          };
      const result = await api.post('/orders', payload);
      toast(`${result.order.code} opened. The client has been notified.`, 'success');
      ctx.navigate(`orders/${result.order.id}`);
    },
  });
}

function guideList(items = []) {
  return `<ul class="guide-list">${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`;
}

function fabricSection(order) {
  const refs = order.styleRefs?.length
    ? `<div class="row" style="gap:8px;margin-top:10px">${order.styleRefs
        .map((ref) => `<a class="tag" href="${esc(ref.url)}" target="_blank" rel="noreferrer">${icon('image', 12)} ${esc(ref.label)}</a>`)
        .join('')}</div>`
    : '';
  return refs;
}

function clientProfileCard(order, data, ctx) {
  const profile = data.clientProfile;
  if (!profile) return '';
  const latest = profile.latestMeasurement;
  const values = latest ? Object.entries(latest.values).slice(0, 8) : [];
  const link =
    ctx.role === 'designer'
      ? `#/clients/${profile.id}`
      : ctx.role === 'customer'
        ? '#/profile'
        : '#/orders';
  return `<div class="card">
    <div class="card-head"><div><h3>${esc(profile.name)}</h3><p>${esc(profile.email)}${profile.phone ? ` · ${esc(profile.phone)}` : ''}</p></div>${avatar(profile.name, '#a26769')}</div>
    <div class="card-body">
      <div class="row" style="gap:6px;margin-bottom:12px">
        ${chip(`${profile.measurementCount} measurement sets`, 'neutral')}
        ${chip(`${profile.patternCount} patterns`, 'neutral')}
      </div>
      ${
        latest
          ? `<div class="tiny muted" style="margin-bottom:6px">Latest measurements · ${fmtDate(latest.recordedAt)} (${esc(latest.unit)})</div>
             <div class="measurement-grid">${values
               .map(([key, value]) => `<div><span>${esc(key)}</span><strong>${esc(value)}</strong></div>`)
               .join('')}</div>
             ${latest.notes ? `<p class="hint" style="margin-top:8px">${esc(latest.notes)}</p>` : ''}`
          : '<p class="hint">No measurements recorded yet. Book a consultation to capture the first set.</p>'
      }
      <a class="btn small ghost block" href="${link}" style="margin-top:12px">${icon('ruler', 14)} Open full client file</a>
    </div>
  </div>`;
}

function paymentRow(order, payment, permissions, reload) {
  const actionable =
    payment.status !== 'paid' &&
    order.status !== 'cancelled' &&
    (permissions.isCustomer || permissions.isAtelier || permissions.isAdmin);
  return `<div class="list-item">
    <div class="grow">
      <strong>${esc(payment.label)} · ${money(payment.amountCents, order.currency)}</strong>
      <small>Due ${fmtDate(payment.dueDate)}${payment.paidAt ? ` · paid ${fmtDate(payment.paidAt)}` : ''}${payment.method ? ` · ${esc(payment.method.replace('_', ' '))}` : ''}</small>
      ${payment.reference ? `<small class="mono" style="display:block">${esc(payment.reference)}</small>` : ''}
    </div>
    <div class="end">
      ${statusChip(payment.state === 'due_soon' ? 'due_soon' : payment.status === 'paid' ? 'paid' : payment.state)}
      ${
        actionable
          ? `<div style="margin-top:6px"><button class="btn small primary" data-pay="${esc(payment.id)}">${permissions.isCustomer ? 'Settle' : 'Record'}</button></div>`
          : ''
      }
    </div>
  </div>`;
}

export async function renderOrderDetail(root, ctx, orderId) {
  root.innerHTML = '<div class="card"><div class="card-body"><p class="muted">Loading the commission…</p></div></div>';
  let data = await api.get(`/orders/${orderId}`);
  const { order, permissions } = data;
  const role = ctx.role;
  const reload = async () => {
    data = await api.get(`/orders/${orderId}`);
    paint();
  };

  const paint = () => {
    const activeStageIndex = stageOrder.indexOf(order.status);
    const canAdvance = permissions.canAdvance && !terminal.has(order.status) && (role === 'admin' ? true : Boolean(order.nextStage));
    const guideItems = role === 'designer' ? order.guide?.artisan : role === 'customer' ? order.guide?.customer : order.guide?.artisan;
    const clientGuide = role === 'customer' ? order.guide?.customer : order.guide?.customer;
    root.innerHTML = `
      <div class="page-head">
        <div>
          <div class="row" style="gap:8px;margin-bottom:6px">
            <button class="btn small ghost" data-action="back">${icon('arrow-right', 14)} All orders</button>
            ${statusChip(order.status)}
            ${statusChip(order.health)}
            ${order.priority === 'rush' ? statusChip('rush') : ''}
          </div>
          <h2>${esc(order.title)}</h2>
          <p>${esc(order.code)} · ${esc(order.garmentType || 'Bespoke')} · opened ${fmtDate(order.createdAt)}</p>
        </div>
        <div class="page-head-actions">
          ${order.conversationId && role !== 'admin' ? `<button class="btn" data-action="message">${icon('chat', 15)} Conversation</button>` : ''}
          ${permissions.isAtelier || permissions.isAdmin ? `<button class="btn ghost" data-action="edit">${icon('sliders', 15)} Edit</button>` : ''}
          ${role === 'customer' ? `<button class="btn ghost" data-action="edit">${icon('pin', 15)} Delivery address</button>` : ''}
          ${canAdvance ? `<button class="btn primary" data-action="advance">${icon('check', 15)} Advance stage</button>` : ''}
        </div>
      </div>

      <div class="split">
        <div class="stack">
          <div class="card">
            <div class="card-head">
              <div><h3>Workflow guide</h3><p>${esc(order.guide?.summary || 'Order closed.')}</p></div>
              <span class="chip chip-accent">${order.progress}% complete</span>
            </div>
            <div class="card-body">
              ${progressBar(order.progress)}
              <div class="stepper" style="margin-top:18px">
                ${order.milestones
                  .map((milestone, index) => {
                    const showGuide =
                      (milestone.state === 'current' || milestone.state === 'overdue') && order.guide?.key === milestone.stage;
                    return `<div class="step ${milestone.state}">
                      <div class="step-dot">${milestone.state === 'completed' ? icon('check', 12) : index + 1}</div>
                      <div class="step-body">
                        <h4>${esc(milestone.label)} ${milestone.state === 'overdue' ? '<span class="chip chip-danger">Overdue</span>' : ''}</h4>
                        <p>${milestone.completedAt ? `Completed ${fmtDate(milestone.completedAt)}` : `Forecast ${fmtDate(milestone.dueDate)}`}</p>
                        ${
                          showGuide
                            ? `<div style="margin-top:10px">
                                <div class="tiny muted" style="margin-bottom:5px">${role === 'customer' ? 'Your next steps' : 'Atelier checklist'}</div>
                                ${guideList(guideItems)}
                                ${
                                  role !== 'customer' && clientGuide?.length
                                    ? `<div class="tiny muted" style="margin:10px 0 5px">What the client sees</div><div class="hint">${clientGuide.map((item) => esc(item)).join(' · ')}</div>`
                                    : ''
                                }
                              </div>`
                            : ''
                        }
                      </div>
                    </div>`;
                  })
                  .join('')}
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><h3>Commission brief</h3><p>Logged for the atelier archive</p></div></div>
            <div class="card-body">
              <p class="muted" style="font-size:12.5px">${esc(order.description || 'No brief supplied yet. Use the conversation to capture the silhouette and occasion.')}</p>
              ${fabricSection(order)}
              <div class="grid grid-2" style="margin-top:16px;gap:10px">
                <div class="mini-stat"><span>Delivery address</span><strong style="font-family:var(--sans);font-size:12px;font-weight:500">${esc(order.deliveryAddress || 'Not set')}</strong></div>
                <div class="mini-stat"><span>Outstanding</span><strong>${money(order.outstandingCents, order.currency)}</strong></div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div><h3>Audit trail</h3><p>Every action is timestamped</p></div></div>
            <div class="card-body">
              <div class="timeline">
                ${[...(order.history || [])]
                  .reverse()
                  .map(
                    (entry) => `<div class="timeline-item ${entry.type === 'stage' ? 'highlight' : ''}">
                      <div class="timeline-dot"></div>
                      <div class="timeline-body">
                        <strong>${esc(entry.message)}</strong>
                        <small>${fmtDate(entry.at, { withTime: true })} · ${esc(entry.actorRole || 'system')}</small>
                      </div>
                    </div>`,
                  )
                  .join('')}
              </div>
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head"><div><h3>Commercials</h3><p>Total ${money(order.amountCents, order.currency)}</p></div></div>
            <div class="card-body">
              <div class="mini-stat"><span>Collected</span><strong>${money(order.paidCents, order.currency)}</strong></div>
              <div class="mini-stat"><span>Outstanding</span><strong>${money(order.outstandingCents, order.currency)}</strong></div>
              <div class="mini-stat"><span>Delivery</span><strong>${fmtDate(order.dueDate)}<br /><small class="muted">${esc(dueHint(order))}</small></strong></div>
              <div class="mini-stat"><span>Collection</span><strong style="font-family:var(--sans);font-size:12px">${esc(order.collectionId ? 'Linked to a collection' : 'Not linked')}</strong></div>
            </div>
          </div>
          <div class="card">
            <div class="card-head"><div><h3>Payment schedule</h3><p>Automated reminders are active</p></div></div>
            <div class="card-body tight">
              <div class="list">
                ${order.payments.map((payment) => paymentRow(order, payment, permissions, reload)).join('')}
              </div>
            </div>
          </div>
          ${clientProfileCard(order, data, ctx)}
        </div>
      </div>`;

    root.querySelector('[data-action="back"]')?.addEventListener('click', () => ctx.navigate('orders'));
    root.querySelector('[data-action="message"]')?.addEventListener('click', () => ctx.navigate(`messages/${order.conversationId}`));
    root.querySelector('[data-action="advance"]')?.addEventListener('click', () => advanceModal(order, reload, ctx.role));
    root.querySelector('[data-action="edit"]')?.addEventListener('click', () => editModal(order, permissions, reload));
    root.querySelectorAll('[data-pay]').forEach((button) => {
      button.addEventListener('click', () => {
        const payment = order.payments.find((row) => row.id === button.dataset.pay);
        payModal(order, payment, permissions, reload);
      });
    });
  };

  const onOrder = (event) => {
    if (event.detail?.id === orderId) reload().catch(() => {});
  };
  window.addEventListener('realtime:order', onOrder);
  const guard = () => window.removeEventListener('realtime:order', onOrder);

  paint();
  return guard;
}

function advanceModal(order, reload, role) {
  const forward = stageOrder.slice(stageOrder.indexOf(order.status) + 1);
  if (!forward.length) return;
  const isAdmin = role === 'admin';
  const options = isAdmin ? forward : order.nextStage ? [order.nextStage.key] : [];
  if (!options.length) {
    toast('This order cannot move forward yet.', 'error');
    return;
  }
  const target = order.nextStage || {};
  openModal({
    title: 'Advance the commission',
    description: `${order.code} · ${order.title}`,
    submitLabel: 'Confirm stage',
    body: `
      <div class="field">
        <label>Next stage</label>
        <select name="stage">${options
          .map((key) => {
            const label = order.milestones.find((milestone) => milestone.stage === key)?.label || key;
            return `<option value="${esc(key)}">${esc(label)}</option>`;
          })
          .join('')}</select>
      </div>
      ${
        target.artisanGuide
          ? `<div class="banner info" style="margin-top:12px">${icon('clock', 16)}<div><strong>${esc(target.label || 'Next stage')}</strong><br><span class="small">${esc(target.summary || '')}</span><br><span class="small">${target.artisanGuide.map((item) => esc(item)).join(' · ')}</span></div></div>`
          : ''
      }
      <div class="field" style="margin-top:12px"><label>Note for the client (optional)</label><textarea name="note" placeholder="The toile has been approved; cutting begins Monday."></textarea></div>
      <p class="hint">Advancing the order notifies the client, posts a milestone in your conversation and recalculates the remaining forecast.</p>`,
    onSubmit: async (data) => {
      await api.post(`/orders/${order.id}/advance`, { stage: data.stage, note: data.note });
      toast('Stage advanced. The client has been guided to the next step.', 'success');
      await reload();
    },
  });
}

function payModal(order, payment, permissions, reload) {
  openModal({
    title: `Settle ${payment.label}`,
    description: `${order.code} · due ${fmtDate(payment.dueDate)}`,
    submitLabel: permissions.isCustomer ? 'Pay (demo)' : 'Record payment',
    body: `
      <div class="banner info">${icon('shield', 16)}<div><strong>${money(payment.amountCents, order.currency)}</strong><br><span class="small">${permissions.isCustomer ? 'This demo records a simulated card settlement. No money moves.' : 'Recording a bank transfer or cash payment clears the instalment immediately.'}</span></div></div>
      <div class="form-grid" style="margin-top:14px">
        <div class="field"><label>Method</label><select name="method">
          <option value="card">Card</option>
          <option value="bank_transfer">Bank transfer</option>
          <option value="cash">Cash</option>
          <option value="other">Other</option>
        </select></div>
        <div class="field"><label>Reference</label><input name="reference" type="text" placeholder="Optional" /></div>
      </div>`,
    onSubmit: async (data) => {
      await api.post(`/orders/${order.id}/payments/${payment.id}/pay`, { method: data.method, reference: data.reference });
      toast(`${payment.label} recorded. Both parties have been notified.`, 'success');
      await reload();
    },
  });
}

function editModal(order, permissions, reload) {
  const customer = permissions.isCustomer;
  openModal({
    title: customer ? 'Delivery address' : 'Edit commission',
    description: order.code,
    submitLabel: 'Save changes',
    body: customer
      ? `<div class="field"><label>Delivery address</label><textarea name="deliveryAddress">${esc(order.deliveryAddress || '')}</textarea></div>`
      : `<div class="form-grid">
          <div class="field"><label>Delivery date</label><input name="dueDate" type="date" value="${esc(order.dueDate)}" /></div>
          <div class="field"><label>Priority</label><select name="priority">
            <option value="standard" ${order.priority === 'standard' ? 'selected' : ''}>Standard</option>
            <option value="rush" ${order.priority === 'rush' ? 'selected' : ''}>Rush</option>
          </select></div>
          <div class="field"><label>Garment type</label><input name="garmentType" type="text" value="${esc(order.garmentType || '')}" /></div>
          <div class="field"><label>Delivery address</label><input name="deliveryAddress" type="text" value="${esc(order.deliveryAddress || '')}" /></div>
          <div class="field full"><label>Notes</label><textarea name="notes">${esc(order.notes || '')}</textarea></div>
        </div>`,
    onSubmit: async (data) => {
      await api.patch(`/orders/${order.id}`, customer ? { deliveryAddress: data.deliveryAddress } : data);
      toast('Order updated.', 'success');
      await reload();
    },
  });
}
