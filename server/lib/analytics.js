import { DAY_MS } from './dates.js';
import { decorateOrder, isTerminal, ORDER_STAGES, STAGE_KEYS, stageMeta } from './workflow.js';

export function platformMetrics(store) {
  const orders = store.all('orders');
  const decorated = orders.map((order) => decorateOrder(order));
  const liveOrders = orders.filter((order) => order.status !== 'cancelled');
  const openOrders = decorated.filter((order) => !isTerminal(order.status) && order.status !== 'cancelled');
  return {
    gmvCents: liveOrders.reduce((sum, order) => sum + (order.amountCents || 0), 0),
    collectedCents: decorated
      .filter((order) => order.status !== 'cancelled')
      .reduce((sum, order) => sum + order.paidCents, 0),
    outstandingCents: openOrders.reduce((sum, order) => sum + order.outstandingCents, 0),
    overdueCents: decorated
      .filter((order) => order.status !== 'cancelled')
      .reduce((sum, order) => sum + order.overdueCents, 0),
    totalOrders: orders.length,
    openOrders: openOrders.length,
    completedOrders: decorated.filter((order) => order.status === 'completed').length,
    atRiskOrders: openOrders.filter((order) => order.health === 'at_risk').length,
    activeDesigners: store.count('designers', (designer) => designer.status === 'active'),
    pendingDesigners: store.count('designers', (designer) => designer.status === 'pending'),
    suspendedDesigners: store.count('designers', (designer) => designer.status === 'suspended'),
    customers: store.count('users', (user) => user.role === 'customer'),
    conversations: store.count('conversations'),
    unreadNotifications: store.count('notifications', (notification) => !notification.readAt),
  };
}

export function pipelineBreakdown(store) {
  const orders = store.all('orders').filter((order) => order.status !== 'cancelled');
  return ORDER_STAGES.map((stage) => {
    const bucket = orders.filter((order) => order.status === stage.key);
    return {
      stage: stage.key,
      label: stage.label,
      count: bucket.length,
      valueCents: bucket.reduce((sum, order) => sum + (order.amountCents || 0), 0),
      overdue: bucket.filter((order) => {
        const current = (order.milestones || []).find((milestone) => milestone.stage === stage.key);
        return current && !current.completedAt && current.dueDate < new Date().toISOString().slice(0, 10);
      }).length,
    };
  });
}

export function weeklyVolume(store, weeks = 8) {
  const payments = store
    .all('orders')
    .filter((order) => order.status !== 'cancelled')
    .flatMap((order) => (order.payments || []).map((payment) => ({ ...payment, currency: order.currency })));
  const now = new Date();
  const startOfWeek = (date) => {
    const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = copy.getUTCDay();
    copy.setUTCDate(copy.getUTCDate() - ((day + 6) % 7));
    return copy;
  };
  const rows = [];
  for (let offset = weeks - 1; offset >= 0; offset -= 1) {
    const start = startOfWeek(new Date(now.getTime() - offset * 7 * DAY_MS));
    const end = new Date(start.getTime() + 7 * DAY_MS);
    const orders = store.all('orders', (order) => {
      const created = new Date(order.createdAt);
      return created >= start && created < end && order.status !== 'cancelled';
    });
    const revenueCents = payments
      .filter((payment) => payment.status === 'paid' && payment.paidAt)
      .filter((payment) => {
        const paidAt = new Date(payment.paidAt);
        return paidAt >= start && paidAt < end;
      })
      .reduce((sum, payment) => sum + payment.amountCents, 0);
    rows.push({
      label: `${start.getUTCMonth() + 1}/${start.getUTCDate()}`,
      startDate: start.toISOString().slice(0, 10),
      orders: orders.length,
      revenueCents,
    });
  }
  return rows;
}

export function designerLeaderboard(store) {
  return store
    .all('designers')
    .map((designer) => {
      const orders = store.all('orders', (order) => order.designerId === designer.id && order.status !== 'cancelled');
      const decorated = orders.map((order) => decorateOrder(order));
      return {
        id: designer.id,
        atelierName: designer.atelierName,
        status: designer.status,
        rating: designer.rating,
        orders: orders.length,
        openOrders: decorated.filter((order) => !isTerminal(order.status)).length,
        gmvCents: orders.reduce((sum, order) => sum + (order.amountCents || 0), 0),
        collectedCents: decorated.reduce((sum, order) => sum + order.paidCents, 0),
        clients: store.count('clients', (client) => client.designerId === designer.id),
      };
    })
    .sort((a, b) => b.gmvCents - a.gmvCents);
}

export function stageBottlenecks(store) {
  const buckets = Object.fromEntries(STAGE_KEYS.map((key) => [key, []]));
  for (const order of store.all('orders')) {
    const history = (order.history || [])
      .filter((entry) => entry.type === 'stage' && entry.stage)
      .sort((a, b) => String(a.at).localeCompare(String(b.at)));
    let previous = new Date(order.createdAt).getTime();
    for (const entry of history) {
      const at = new Date(entry.at).getTime();
      const days = Math.max(0, Math.min(60, (at - previous) / DAY_MS));
      if (buckets[entry.stage]) buckets[entry.stage].push(days);
      previous = at;
    }
  }
  return STAGE_KEYS.map((key) => {
    const samples = buckets[key];
    const averageDays = samples.length
      ? samples.reduce((sum, value) => sum + value, 0) / samples.length
      : stageMeta(key).durationDays;
    return {
      stage: key,
      label: stageMeta(key).label,
      averageDays: Math.round(averageDays * 10) / 10,
      plannedDays: stageMeta(key).durationDays,
      sampleSize: samples.length,
    };
  });
}

export function activityFeed(store, limit = 20) {
  const designers = Object.fromEntries(store.all('designers').map((designer) => [designer.id, designer.atelierName]));
  const orders = Object.fromEntries(store.all('orders').map((order) => [order.id, order]));
  const events = [];
  for (const order of Object.values(orders)) {
    for (const entry of order.history || []) {
      events.push({
        at: entry.at,
        type: entry.type,
        message: entry.message,
        orderId: order.id,
        orderCode: order.code,
        orderTitle: order.title,
        designerName: designers[order.designerId] || 'Atelier',
      });
    }
  }
  for (const designer of store.all('designers')) {
    for (const entry of designer.statusHistory || []) {
      events.push({
        at: entry.at,
        type: 'atelier_status',
        message: `${designer.atelierName} marked ${entry.status}${entry.reason ? ` — ${entry.reason}` : ''}`,
        designerName: designer.atelierName,
      });
    }
  }
  return events.filter((event) => event.at).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit);
}

export function collectionsAtRisk(store, days = 21) {
  const today = new Date().toISOString().slice(0, 10);
  return store
    .all('collections')
    .filter((collection) => collection.deadlineDate && !['launched', 'archived'].includes(collection.status))
    .map((collection) => {
      const designer = store.get('designers', collection.designerId);
      const orderCount = store.count(
        'orders',
        (order) => order.collectionId === collection.id && order.status !== 'cancelled' && order.status !== 'completed',
      );
      const deadlineMs = new Date(`${collection.deadlineDate}T00:00:00.000Z`).getTime();
      const daysLeft = Math.round((deadlineMs - new Date(`${today}T00:00:00.000Z`).getTime()) / DAY_MS);
      return {
        ...collection,
        designerName: designer?.atelierName || 'Atelier',
        openOrders: orderCount,
        daysLeft,
      };
    })
    .filter((collection) => collection.daysLeft <= days)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
