import express from 'express';
import { asyncRoute } from '../lib/errors.js';
import {
  activityFeed,
  collectionsAtRisk,
  designerLeaderboard,
  pipelineBreakdown,
  platformMetrics,
  weeklyVolume,
} from '../lib/analytics.js';
import { conversationView, designerView, orderView } from '../lib/views.js';
import { isTerminal, ORDER_STAGES } from '../lib/workflow.js';
import { AUTOMATION_RULES } from '../lib/engine.js';
import { config } from '../config.js';

export function createDashboardRouter({ store }) {
  const router = express.Router();

  router.get(
    '/',
    asyncRoute((req, res) => {
      if (req.user.role === 'admin') return res.json(adminDashboard(store));
      if (req.user.role === 'designer') return res.json(designerDashboard(store, req));
      return res.json(customerDashboard(store, req));
    }),
  );

  return router;
}

function designerDashboard(store, req) {
  const designer = store.get('designers', req.actor.designerId);
  const orders = store
    .all('orders', (order) => order.designerId === designer.id)
    .map((order) => orderView(store, order));
  const active = orders.filter((order) => !isTerminal(order.status));
  const conversations = store
    .all('conversations', (conversation) => conversation.designerId === designer.id)
    .map((conversation) => conversationView(store, conversation, req.user.id))
    .sort((a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt)));

  const milestones = active
    .flatMap((order) =>
      order.milestones
        .filter((milestone) => milestone.state === 'current' || milestone.state === 'overdue')
        .map((milestone) => ({
          orderId: order.id,
          orderCode: order.code,
          orderTitle: order.title,
          clientName: order.client?.name || 'Client',
          ...milestone,
        })),
    )
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));

  const payments = active
    .flatMap((order) =>
      order.payments
        .filter((payment) => payment.status !== 'paid')
        .map((payment) => ({
          ...payment,
          orderId: order.id,
          orderCode: order.code,
          orderTitle: order.title,
          clientName: order.client?.name || 'Client',
          currency: order.currency,
        })),
    )
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));

  const today = new Date().toISOString().slice(0, 10);
  const collections = store
    .all('collections', (collection) => collection.designerId === designer.id && collection.status !== 'archived')
    .map((collection) => ({
      ...collection,
      daysLeft: Math.round(
        (new Date(`${collection.deadlineDate}T00:00:00.000Z`) - new Date(`${today}T00:00:00.000Z`)) / 86400000,
      ),
      openOrders: store.count(
        'orders',
        (order) => order.collectionId === collection.id && order.status !== 'cancelled' && order.status !== 'completed',
      ),
    }))
    .sort((a, b) => String(a.deadlineDate).localeCompare(String(b.deadlineDate)));

  return {
    role: 'designer',
    designer: designerView(store, designer, { privateView: true }),
    kpis: {
      activeOrders: active.length,
      clients: store.count('clients', (client) => client.designerId === designer.id),
      publishedPieces: store.count('portfolio', (item) => item.designerId === designer.id && item.status === 'published'),
      paidCents: orders.filter((order) => order.status !== 'cancelled').reduce((sum, order) => sum + order.paidCents, 0),
      outstandingCents: active.reduce((sum, order) => sum + order.outstandingCents, 0),
      overdueCents: active.reduce((sum, order) => sum + order.overdueCents, 0),
      unreadMessages: conversations.reduce((sum, conversation) => sum + conversation.unread, 0),
      atRiskOrders: active.filter((order) => order.health === 'at_risk').length,
    },
    pipeline: ORDER_STAGES.map((stage) => ({
      stage: stage.key,
      label: stage.label,
      count: active.filter((order) => order.status === stage.key).length,
    })),
    upcomingMilestones: milestones.slice(0, 8),
    upcomingPayments: payments.slice(0, 8),
    collections: collections.slice(0, 5),
    conversations: conversations.slice(0, 5),
    recentOrders: active.slice(0, 6),
  };
}

function customerDashboard(store, req) {
  const orders = store
    .all('orders', (order) => order.customerUserId === req.user.id)
    .map((order) => orderView(store, order));
  const active = orders.filter((order) => !isTerminal(order.status));
  const designer = store.get('designers', req.actor.designerId);
  const conversations = store
    .all('conversations', (conversation) => conversation.customerUserId === req.user.id)
    .map((conversation) => conversationView(store, conversation, req.user.id))
    .sort((a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt)));
  const nextPayment = active
    .flatMap((order) =>
      order.payments
        .filter((payment) => payment.status !== 'paid')
        .map((payment) => ({
          ...payment,
          orderId: order.id,
          orderCode: order.code,
          orderTitle: order.title,
          currency: order.currency,
        })),
    )
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  const milestones = active
    .flatMap((order) =>
      order.milestones
        .filter((milestone) => milestone.state === 'current' || milestone.state === 'overdue')
        .map((milestone) => ({
          orderId: order.id,
          orderCode: order.code,
          orderTitle: order.title,
          atelier: order.designer?.atelierName,
          ...milestone,
        })),
    )
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));

  return {
    role: 'customer',
    atelier: designer ? designerView(store, designer) : null,
    kpis: {
      activeOrders: active.length,
      totalOrders: orders.length,
      outstandingCents: active.reduce((sum, order) => sum + order.outstandingCents, 0),
      unreadMessages: conversations.reduce((sum, conversation) => sum + conversation.unread, 0),
      daysToNextDelivery: active.reduce((closest, order) => {
        if (order.daysToDelivery === null) return closest;
        if (order.daysToDelivery < 0) return closest;
        return closest === null || order.daysToDelivery < closest ? order.daysToDelivery : closest;
      }, null),
    },
    orders: active,
    recentOrders: orders.slice(0, 6),
    upcomingPayments: nextPayment.slice(0, 6),
    milestones: milestones.slice(0, 6),
    conversations: conversations.slice(0, 5),
  };
}

function adminDashboard(store) {
  const metrics = platformMetrics(store);
  const riskOrders = store
    .all('orders')
    .map((order) => orderView(store, order))
    .filter((order) => !isTerminal(order.status) && order.health === 'at_risk')
    .slice(0, 6);
  const pendingDesigners = store
    .all('designers', (designer) => designer.status === 'pending')
    .map((designer) => designerView(store, designer, { privateView: true }));
  const runs = store.all('automationRuns').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  return {
    role: 'admin',
    kpis: metrics,
    pipeline: pipelineBreakdown(store),
    weekly: weeklyVolume(store, 8),
    topDesigners: designerLeaderboard(store).slice(0, 5),
    riskOrders,
    pendingDesigners,
    collectionsAtRisk: collectionsAtRisk(store).slice(0, 6),
    activity: activityFeed(store, 8),
    engine: {
      intervalMs: config.engineIntervalMs,
      rules: AUTOMATION_RULES,
      lastRun: runs[0] || null,
      runsLast24h: runs.filter((run) => new Date(run.createdAt).getTime() > Date.now() - 86400000).length,
    },
  };
}
