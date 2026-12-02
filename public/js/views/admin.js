import { api } from '../api.js';
import {
  avatar,
  chip,
  compactMoney,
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
  const { kpis, pipeline, weekly, topDesigners, riskOrders, pendingDesigners, collectionsAtRisk, activity, engine } = data;
  const maxRevenue = Math.max(1, ...weekly.map((week) => week.revenueCents));

  root.innerHTML = `
    <div class="page-head">
      <div><h2>The house at a glance</h2><p>Master oversight of every atelier, commission and automated workflow signal.</p></div>
      <div class="page-head-actions">
        <button class="btn ghost" data-action="run-engine">${icon('clock', 15)} Run automation</button>
        <button class="btn primary" data-action="approvals">${icon('shield', 15)} Approvals ${pendingDesigners.length ? `(${pendingDesigners.length})` : ''}</button>
      </div>
    </div>

    <div class="grid grid-4" style="margin-bottom:18px">
      ${kpi({ label: 'Platform GMV', value: money(kpis.gmvCents), hint: `${money(kpis.collectedCents)} collected`, iconName: 'chart', accent: true })}
      ${kpi({ label: 'Open commissions', value: kpis.openOrders, hint: `${kpis.atRiskOrders} at risk · ${money(kpis.outstandingCents)} outstanding`, iconName: 'bag' })}
      ${kpi({ label: 'Active ateliers', value: kpis.activeDesigners, hint: `${kpis.pendingDesigners} pending approval`, iconName: 'shield' })}
      ${kpi({ label: 'Private clients', value: kpis.customers, hint: `${kpis.conversations} conversations`, iconName: 'users' })}
    </div>

    <div class="split">
      <div class="stack">
        <div class="card">
          <div class="card-head">
            <div><h3>Revenue & order intake</h3><p>Last eight weeks · settled payments and new commissions</p></div>
            <span class="chip chip-accent">${money(kpis.collectedCents)} settled</span>
          </div>
          <div class="card-body">
            <div class="bars">
              ${weekly
                .map(
                  (week) => `<div class="bar-col" title="${week.orders} orders · ${money(week.revenueCents)}">
                    <em>${week.orders}</em>
                    <div class="bar" style="height:${Math.max(3, (week.revenueCents / maxRevenue) * 100)}%"></div>
                    <small>${esc(week.label)}</small>
                  </div>`,
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Workflow pipeline</h3><p>Commissions by production stage</p></div><a class="btn small ghost" href="#/orders">All orders ${icon('arrow-right', 13)}</a></div>
          <div class="card-body">
            <div class="pipeline">
              ${pipeline
                .filter((stage) => stage.count > 0)
                .map(
                  (stage) => `<div class="pipeline-stage ${stage.overdue ? '' : 'active'}">
                    <strong>${stage.count}</strong>
                    <span>${esc(stage.label)}</span>
                    ${stage.overdue ? `<div class="tiny" style="color:var(--danger);margin-top:3px">${stage.overdue} overdue</div>` : `<div class="tiny muted" style="margin-top:3px">${compactMoney(stage.valueCents)}</div>`}
                  </div>`,
                )
                .join('') || '<p class="hint">No live commissions.</p>'}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Delivery risk</h3><p>Overdue stages or unsettled instalments</p></div><a class="btn small ghost" href="#/analytics">Analytics ${icon('arrow-right', 13)}</a></div>
          <div class="card-body tight">
            ${
              riskOrders.length
                ? `<div class="list">${riskOrders
                    .map(
                      (order) => `<div class="list-item clickable" data-order="${esc(order.id)}">
                        <div class="grow">
                          <strong>${esc(order.title)}</strong>
                          <small>${esc(order.designer?.atelierName || 'Atelier')} · ${esc(order.client?.name || 'Client')} · ${esc(order.code)}</small>
                        </div>
                        <div class="end">
                          ${statusChip(order.health)}
                          <div class="tiny muted" style="margin-top:3px">${money(order.overdueCents, order.currency)} overdue</div>
                        </div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No orders currently at risk. The engine is keeping the platform on track.</p>'
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Platform activity</h3><p>Stage changes, payments and atelier decisions</p></div></div>
          <div class="card-body tight">
            <div class="timeline">
              ${activity
                .map(
                  (event) => `<div class="timeline-item ${event.type === 'stage' ? 'highlight' : ''}">
                    <div class="timeline-dot"></div>
                    <div class="timeline-body">
                      <strong>${esc(event.message)}</strong>
                      <small>${esc(event.designerName || 'Platform')}${event.orderCode ? ` · ${esc(event.orderCode)}` : ''} · ${esc(relative(event.at))}</small>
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
          <div class="card-head"><div><h3>Atelier approvals</h3><p>${pendingDesigners.length} waiting for verification</p></div><span class="chip chip-warning">Queue</span></div>
          <div class="card-body tight">
            ${
              pendingDesigners.length
                ? `<div class="list">${pendingDesigners
                    .map(
                      (designer) => `<div class="list-item">
                        <div class="grow"><strong>${esc(designer.atelierName)}</strong><small>${esc(designer.location || 'Location not set')} · applied ${fmtDate(designer.createdAt)}</small></div>
                        <button class="btn small primary" data-approve="${esc(designer.id)}">Approve</button>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No ateliers waiting. Every house is verified.</p>'
            }
            <a class="btn small ghost block" href="#/designers" style="margin-top:10px">Open atelier control</a>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Atelier leaderboard</h3><p>By commission value</p></div></div>
          <div class="card-body tight">
            <div class="list">
              ${topDesigners
                .map(
                  (designer, index) => `<div class="list-item">
                    <div class="live-dot" style="width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--paper);border:1px solid var(--line);font-size:10px;font-weight:600;color:var(--muted)">${index + 1}</div>
                    <div class="grow"><strong>${esc(designer.atelierName)}</strong><small>${designer.orders} orders · ${designer.clients} clients · ★ ${designer.rating || '—'}</small></div>
                    <div class="end mono">${compactMoney(designer.gmvCents)}</div>
                  </div>`,
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Collection risk</h3><p>Deadlines inside 21 days</p></div></div>
          <div class="card-body tight">
            ${
              collectionsAtRisk.length
                ? `<div class="list">${collectionsAtRisk
                    .map(
                      (collection) => `<div class="list-item">
                        <div class="grow"><strong>${esc(collection.name)}</strong><small>${esc(collection.designerName)} · ${collection.openOrders} open orders</small></div>
                        <div class="end">${collection.daysLeft < 0 ? `<span class="chip chip-danger">${Math.abs(collection.daysLeft)}d overdue</span>` : `<span class="chip chip-warning">${collection.daysLeft}d</span>`}</div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No collection deadlines inside the warning window.</p>'
            }
          </div>
        </div>

        <div class="card flat" style="background:#fbf6ee">
          <div class="card-head"><div><h3>Automation engine</h3><p>${engine.runsLast24h} run${engine.runsLast24h === 1 ? '' : 's'} in the last 24h</p></div><span class="chip chip-success">Live</span></div>
          <div class="card-body">
            <div class="mini-stat"><span>Rules armed</span><strong>${engine.rules.length}</strong></div>
            <div class="mini-stat"><span>Last run</span><strong style="font-size:12px;font-family:var(--sans)">${engine.lastRun ? `${relative(engine.lastRun.finishedAt)} · ${engine.lastRun.notifications} alerts` : 'Not yet run'}</strong></div>
            <div class="mini-stat"><span>Interval</span><strong style="font-size:12px;font-family:var(--sans)">${Math.round(engine.intervalMs / 1000)} seconds</strong></div>
            <button class="btn small ghost block" data-action="run-engine" style="margin-top:10px">Run a cycle now</button>
          </div>
        </div>
      </div>
    </div>`;

  root.querySelectorAll('[data-order]').forEach((row) => row.addEventListener('click', () => ctx.navigate(`orders/${row.dataset.order}`)));
  root.querySelectorAll('[data-approve]').forEach((button) =>
    button.addEventListener('click', async () => {
      try {
        await api.post(`/designers/${button.dataset.approve}/status`, { status: 'active', reason: 'Verified by platform administration' });
        toast('Atelier approved and notified.', 'success');
        renderOverview(root, ctx);
      } catch (error) {
        toast(error.message, 'error');
      }
    }),
  );
  root.querySelector('[data-action="approvals"]')?.addEventListener('click', () => ctx.navigate('designers'));
  root.querySelectorAll('[data-action="run-engine"]').forEach((button) =>
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const { run } = await api.post('/admin/engine/run');
        toast(`Automation cycle complete · ${run.notifications} notification(s) raised.`, 'success');
        renderOverview(root, ctx);
      } catch (error) {
        toast(error.message, 'error');
      } finally {
        button.disabled = false;
      }
    }),
  );
}

export async function renderDesigners(root, ctx) {
  const { designers } = await api.get('/designers');
  let filter = 'all';
  let q = '';

  root.innerHTML = `
    <div class="page-head">
      <div><h2>Atelier control</h2><p>${designers.length} houses registered · verify, suspend and inspect each tenant.</p></div>
      <div class="page-head-actions">
        <input type="search" placeholder="Search atelier, city or specialty…" data-search style="min-width:250px" />
      </div>
    </div>
    <div class="card">
      <div class="card-head">
        <div class="row" style="gap:7px" data-tabs>
          ${['all', 'active', 'pending', 'suspended']
            .map((key) => `<button class="btn small ${filter === key ? 'primary' : 'ghost'}" data-filter="${key}">${key === 'all' ? 'All ateliers' : key[0].toUpperCase() + key.slice(1)}</button>`)
            .join('')}
        </div>
        <span class="chip chip-plain" data-count>${designers.length}</span>
      </div>
      <div class="card-body tight" data-region></div>
    </div>`;

  const region = root.querySelector('[data-region]');
  const count = root.querySelector('[data-count]');

  const paint = () => {
    const filtered = designers.filter((designer) => {
      if (filter !== 'all' && designer.status !== filter) return false;
      if (!q) return true;
      return [designer.atelierName, designer.location, designer.owner?.name, ...(designer.specialties || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase());
    });
    count.textContent = `${filtered.length} ateliers`;
    if (!filtered.length) {
      region.innerHTML = emptyState('No ateliers match', 'Try a different status filter or search term.', 'shield');
      return;
    }
    region.innerHTML = `<div class="table-wrap"><table>
      <thead><tr><th>Atelier</th><th>Owner</th><th>Location</th><th>Rating</th><th>Portfolio</th><th>Clients</th><th>Open orders</th><th>Status</th><th></th></tr></thead>
      <tbody>${filtered
        .map(
          (designer) => `<tr class="clickable" data-designer="${esc(designer.id)}">
            <td class="cell-title"><strong>${esc(designer.atelierName)}</strong><small>${esc(designer.tagline || '')}</small></td>
            <td>${esc(designer.owner?.name || '—')}<br><small class="muted">${esc(designer.owner?.email || '')}</small></td>
            <td>${esc(designer.location || '—')}<br><small class="muted">${(designer.specialties || []).slice(0, 2).join(' · ')}</small></td>
            <td>${designer.rating ? `★ ${designer.rating}` : '—'}</td>
            <td>${designer.portfolioCount}</td>
            <td>${designer.clients}</td>
            <td>${designer.activeOrders}</td>
            <td>${statusChip(designer.status)}</td>
            <td class="right">
              ${
                designer.status === 'pending'
                  ? `<button class="btn small primary" data-approve="${esc(designer.id)}">Approve</button>`
                  : designer.status === 'active'
                    ? `<button class="btn small danger" data-suspend="${esc(designer.id)}">Suspend</button>`
                    : `<button class="btn small ghost" data-reinstate="${esc(designer.id)}">Reinstate</button>`
              }
            </td>
          </tr>`,
        )
        .join('')}</tbody>
    </table></div>`;
    bindActions();
  };

  const bindActions = () => {
    region.querySelectorAll('[data-designer]').forEach((row) =>
      row.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        const designer = designers.find((entry) => entry.id === row.dataset.designer);
        openModal({
          title: designer.atelierName,
          description: `${designer.location || 'Location not set'} · joined ${fmtDate(designer.createdAt)}`,
          hideSubmit: true,
          wide: true,
          body: `<div class="grid grid-3" style="gap:10px;margin-bottom:14px">
              <div class="mini-stat"><span>Portfolio</span><strong>${designer.portfolioCount}</strong></div>
              <div class="mini-stat"><span>Clients</span><strong>${designer.clients}</strong></div>
              <div class="mini-stat"><span>Open orders</span><strong>${designer.activeOrders}</strong></div>
            </div>
            <p class="small muted">${esc(designer.bio || 'No atelier biography yet.')}</p>
            <div class="row" style="gap:6px;margin-top:12px">${(designer.specialties || []).map((specialty) => chip(specialty, 'accent')).join('')}</div>
            <div class="mini-stat" style="margin-top:14px"><span>Invite code</span><strong class="mono" style="font-size:13px">${esc(designer.inviteCode || '—')}</strong></div>
            <div class="mini-stat"><span>Commission</span><strong style="font-size:13px;font-family:var(--sans)">${Math.round((designer.commissionRate || 0) * 100)}%</strong></div>
            <div class="mini-stat"><span>Website</span><strong style="font-size:12px;font-family:var(--sans)">${esc(designer.website || '—')}</strong></div>`,
        });
      }),
    );
    region.querySelectorAll('[data-approve]').forEach((button) =>
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await api.post(`/designers/${button.dataset.approve}/status`, { status: 'active', reason: 'Verified by platform administration' });
          toast('Atelier approved.', 'success');
          await renderDesigners(root, ctx);
        } catch (error) {
          toast(error.message, 'error');
          button.disabled = false;
        }
      }),
    );
    region.querySelectorAll('[data-suspend]').forEach((button) =>
      button.addEventListener('click', () => {
        openModal({
          title: 'Suspend this atelier?',
          description: 'Trading access pauses immediately; data is retained.',
          submitLabel: 'Suspend atelier',
          body: `<div class="field"><label>Reason (shared with the atelier)</label><textarea name="reason" placeholder="Repeated missed delivery milestones…"></textarea></div>`,
          onSubmit: async (data) => {
            await api.post(`/designers/${button.dataset.suspend}/status`, { status: 'suspended', reason: data.reason });
            toast('Atelier suspended.', 'success');
            await renderDesigners(root, ctx);
          },
        });
      }),
    );
    region.querySelectorAll('[data-reinstate]').forEach((button) =>
      button.addEventListener('click', async () => {
        const confirmed = await confirmDialog({ title: 'Reinstate atelier?', message: 'The atelier regains trading access immediately.', confirmLabel: 'Reinstate', tone: 'primary' });
        if (!confirmed) return;
        try {
          await api.post(`/designers/${button.dataset.reinstate}/status`, { status: 'active', reason: 'Reinstated by platform administration' });
          toast('Atelier reinstated.', 'success');
          await renderDesigners(root, ctx);
        } catch (error) {
          toast(error.message, 'error');
        }
      }),
    );
  };

  root.querySelectorAll('[data-filter]').forEach((button) =>
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      root.querySelectorAll('[data-filter]').forEach((entry) => {
        entry.classList.toggle('primary', entry.dataset.filter === filter);
        entry.classList.toggle('ghost', entry.dataset.filter !== filter);
      });
      paint();
    }),
  );
  root.querySelector('[data-search]').addEventListener('input', (event) => {
    q = event.target.value;
    paint();
  });
  paint();
}

export async function renderAnalytics(root, ctx) {
  const [analytics, automation] = await Promise.all([api.get('/admin/analytics?weeks=12'), api.get('/admin/automation')]);
  const { metrics, pipeline, weekly, topDesigners, bottlenecks, riskOrders, collections, pendingDesigners } = analytics;
  const maxRevenue = Math.max(1, ...weekly.map((week) => week.revenueCents));
  const maxBottleneck = Math.max(1, ...bottlenecks.map((stage) => stage.averageDays));

  root.innerHTML = `
    <div class="page-head">
      <div><h2>Platform analytics</h2><p>Revenue velocity, workflow bottlenecks and automated escalation health.</p></div>
      <div class="page-head-actions"><button class="btn ghost" data-action="run-engine">${icon('clock', 15)} Run automation cycle</button></div>
    </div>
    <div class="grid grid-4" style="margin-bottom:18px">
      ${kpi({ label: 'GMV', value: money(metrics.gmvCents), hint: `${money(metrics.collectedCents)} collected`, iconName: 'chart', accent: true })}
      ${kpi({ label: 'Outstanding', value: money(metrics.outstandingCents), hint: `${money(metrics.overdueCents)} overdue`, iconName: 'clock' })}
      ${kpi({ label: 'At-risk orders', value: metrics.atRiskOrders, hint: `${metrics.openOrders} open commissions`, iconName: 'alert' })}
      ${kpi({ label: 'Atelier health', value: `${metrics.activeDesigners}/${metrics.activeDesigners + metrics.pendingDesigners + metrics.suspendedDesigners}`, hint: `${metrics.pendingDesigners} awaiting approval`, iconName: 'shield' })}
    </div>
    <div class="split">
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Settled revenue by week</h3><p>Last twelve weeks</p></div><span class="chip chip-plain">${metrics.completedOrders} completed</span></div>
          <div class="card-body">
            <div class="bars">
              ${weekly
                .map(
                  (week) => `<div class="bar-col" title="${week.orders} orders · ${money(week.revenueCents)}">
                    <em>${week.orders}</em>
                    <div class="bar" style="height:${Math.max(3, (week.revenueCents / maxRevenue) * 100)}%"></div>
                    <small>${esc(week.label)}</small>
                  </div>`,
                )
                .join('')}
            </div>
            <p class="hint" style="margin-top:10px">Bar height shows settled instalments; the number above each bar counts commissions opened that week.</p>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Stage bottlenecks</h3><p>Average days actually spent per completed stage</p></div></div>
          <div class="card-body">
            ${bottlenecks
              .map(
                (stage) => `<div style="margin-bottom:10px">
                  <div class="spread" style="margin-bottom:4px">
                    <span class="small">${esc(stage.label)}</span>
                    <span class="tiny muted">${stage.averageDays}d avg · ${stage.plannedDays}d planned · n=${stage.sampleSize}</span>
                  </div>
                  ${progressBar((stage.averageDays / maxBottleneck) * 100, stage.averageDays > stage.plannedDays ? 'var(--danger)' : undefined)}
                </div>`,
              )
              .join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Atelier performance</h3><p>Commission value and collection rate</p></div></div>
          <div class="card-body tight">
            <div class="table-wrap"><table>
              <thead><tr><th>Atelier</th><th>Status</th><th>Orders</th><th>Clients</th><th>GMV</th><th>Collected</th></tr></thead>
              <tbody>${topDesigners
                .map(
                  (designer) => `<tr>
                    <td class="cell-title"><strong>${esc(designer.atelierName)}</strong><small>★ ${designer.rating || '—'} · ${designer.openOrders} open</small></td>
                    <td>${statusChip(designer.status)}</td>
                    <td>${designer.orders}</td>
                    <td>${designer.clients}</td>
                    <td class="mono">${money(designer.gmvCents)}</td>
                    <td class="mono">${money(designer.collectedCents)}</td>
                  </tr>`,
                )
                .join('')}</tbody>
            </table></div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Automation rules</h3><p>Every rule is idempotent and deduplicated per window</p></div><span class="chip chip-success">${automation.rules.length} armed</span></div>
          <div class="card-body tight">
            <div class="list">
              ${automation.rules
                .map(
                  (rule) => `<div class="list-item">
                    <div class="grow"><strong>${esc(rule.label)}</strong><small>${esc(rule.description)}</small></div>
                    <span class="chip chip-accent">${icon('check', 11)}</span>
                  </div>`,
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Recent automation runs</h3><p>Notifications raised by the workflow guide</p></div></div>
          <div class="card-body tight">
            ${
              automation.runs.length
                ? `<div class="list">${automation.runs
                    .slice(0, 8)
                    .map(
                      (run) => `<div class="list-item">
                        <div class="grow">
                          <strong>${run.notifications} notification${run.notifications === 1 ? '' : 's'} · ${run.checks} checks</strong>
                          <small>${fmtDate(run.createdAt, { withTime: true })} · ${run.actions.length} logged action(s)</small>
                        </div>
                        <span class="chip chip-${run.notifications ? 'warning' : 'success'}">${run.notifications ? 'Active' : 'Quiet'}</span>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">The engine will log its first cycle shortly.</p>'
            }
          </div>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>Risk register</h3><p>${riskOrders.length} commission${riskOrders.length === 1 ? '' : 's'} flagged</p></div></div>
          <div class="card-body tight">
            ${
              riskOrders.length
                ? `<div class="list">${riskOrders
                    .map(
                      (order) => `<div class="list-item clickable" data-order="${esc(order.id)}">
                        <div class="grow"><strong>${esc(order.title)}</strong><small>${esc(order.designer?.atelierName || 'Atelier')} · ${esc(order.client?.name || 'Client')}</small></div>
                        <div class="end">${statusChip(order.health)}<div class="tiny muted">${money(order.outstandingCents, order.currency)}</div></div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No delivery risk detected.</p>'
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Collections at risk</h3><p>Inside the 45-day window</p></div></div>
          <div class="card-body tight">
            ${
              collections.length
                ? `<div class="list">${collections
                    .map(
                      (collection) => `<div class="list-item">
                        <div class="grow"><strong>${esc(collection.name)}</strong><small>${esc(collection.designerName)} · ${collection.openOrders} orders · ${fmtDate(collection.deadlineDate)}</small></div>
                        <div class="end">${collection.daysLeft < 0 ? `<span class="chip chip-danger">${Math.abs(collection.daysLeft)}d over</span>` : `<span class="chip chip-${collection.daysLeft <= 7 ? 'warning' : 'neutral'}">${collection.daysLeft}d</span>`}</div>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No collection deadlines in the window.</p>'
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Pending approvals</h3><p>Ateliers waiting to trade</p></div></div>
          <div class="card-body tight">
            ${
              pendingDesigners.length
                ? `<div class="list">${pendingDesigners
                    .map(
                      (designer) => `<div class="list-item">
                        <div class="grow"><strong>${esc(designer.atelierName)}</strong><small>${esc(designer.owner?.name || '')} · ${esc(designer.location || '')}</small></div>
                        <a class="btn small ghost" href="#/designers">Review</a>
                      </div>`,
                    )
                    .join('')}</div>`
                : '<p class="hint">No pending ateliers.</p>'
            }
          </div>
        </div>
      </div>
    </div>`;

  root.querySelectorAll('[data-order]').forEach((row) => row.addEventListener('click', () => ctx.navigate(`orders/${row.dataset.order}`)));
  root.querySelectorAll('[data-action="run-engine"]').forEach((button) =>
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const { run } = await api.post('/admin/engine/run');
        toast(`Automation cycle complete · ${run.notifications} notification(s).`, 'success');
        renderAnalytics(root, ctx);
      } catch (error) {
        toast(error.message, 'error');
      } finally {
        button.disabled = false;
      }
    }),
  );
}
