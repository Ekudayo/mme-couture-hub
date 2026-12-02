import express from 'express';
import { asyncRoute } from '../lib/errors.js';
import { requireRole } from '../lib/auth.js';
import {
  activityFeed,
  collectionsAtRisk,
  designerLeaderboard,
  pipelineBreakdown,
  platformMetrics,
  stageBottlenecks,
  weeklyVolume,
} from '../lib/analytics.js';
import { runAutomationCycle, AUTOMATION_RULES } from '../lib/engine.js';
import { designerView, orderView } from '../lib/views.js';
import { isTerminal } from '../lib/workflow.js';
import { config } from '../config.js';

export function createAdminRouter({ store, notifier }) {
  const router = express.Router();
  router.use(requireRole('admin'));

  router.get(
    '/analytics',
    asyncRoute((req, res) => {
      const weeks = Math.max(4, Math.min(26, Number(req.query.weeks) || 8));
      const riskOrders = store
        .all('orders')
        .map((order) => orderView(store, order))
        .filter((order) => !isTerminal(order.status) && order.health === 'at_risk');
      res.json({
        metrics: platformMetrics(store),
        pipeline: pipelineBreakdown(store),
        weekly: weeklyVolume(store, weeks),
        topDesigners: designerLeaderboard(store),
        bottlenecks: stageBottlenecks(store),
        riskOrders,
        collections: collectionsAtRisk(store, 45),
        pendingDesigners: store
          .all('designers', (designer) => designer.status === 'pending')
          .map((designer) => designerView(store, designer, { privateView: true })),
      });
    }),
  );

  router.get(
    '/automation',
    asyncRoute((req, res) => {
      const runs = store.all('automationRuns').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      res.json({
        rules: AUTOMATION_RULES,
        intervalMs: config.engineIntervalMs,
        runs: runs.slice(0, 25),
        lastRun: runs[0] || null,
      });
    }),
  );

  router.post(
    '/engine/run',
    asyncRoute((req, res) => {
      const run = runAutomationCycle({ store, notifier });
      res.json({ run, rules: AUTOMATION_RULES.length });
    }),
  );

  router.get(
    '/activity',
    asyncRoute((req, res) => {
      const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 30));
      res.json({ activity: activityFeed(store, limit) });
    }),
  );

  return router;
}
