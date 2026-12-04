import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { config } from '../config.js';
import { JsonStore } from '../db/store.js';
import { buildSeed } from '../db/seed.js';
import { authenticate } from './auth.js';
import { errorHandler, notFound } from './errors.js';
import { createMailer } from './mailer.js';
import { Notifier } from './notify.js';
import { AUTOMATION_RULES, runAutomationCycle } from './engine.js';
import { attachRealtime } from '../realtime/socket.js';
import { createAdminRouter } from '../routes/admin.routes.js';
import { createAuthRouter } from '../routes/auth.routes.js';
import { createClientsRouter } from '../routes/clients.routes.js';
import { createCollectionsRouter } from '../routes/collections.routes.js';
import { createDashboardRouter } from '../routes/dashboard.routes.js';
import { createDesignersRouter } from '../routes/designers.routes.js';
import { createMessagesRouter } from '../routes/messages.routes.js';
import { createNotificationsRouter } from '../routes/notifications.routes.js';
import { createOrdersRouter } from '../routes/orders.routes.js';
import { createPortfolioRouter } from '../routes/portfolio.routes.js';
import { createUploadsRouter } from '../routes/uploads.routes.js';

export function createApplication(options = {}) {
  const dataDir = options.dataDir || config.dataDir;
  const uploadsDir = options.uploadsDir || config.uploadsDir;
  fs.mkdirSync(uploadsDir, { recursive: true });

  const store = options.store || new JsonStore({ dir: dataDir, seedFactory: buildSeed });
  const mailer = options.mailer || createMailer();
  const app = express();
  const httpServer = http.createServer(app);
  const io = attachRealtime({ httpServer, store });
  app.set('io', io);
  const notifier = new Notifier({ store, io });

  const engine = {
    intervalMs: config.engineIntervalMs,
    timer: null,
    lastRun: null,
    running: false,
    rules: AUTOMATION_RULES,
    runNow() {
      if (this.running) return this.lastRun;
      this.running = true;
      try {
        this.lastRun = runAutomationCycle({ store, notifier });
      } catch (error) {
        console.error('[engine] automation cycle failed:', error);
      } finally {
        this.running = false;
      }
      return this.lastRun;
    },
    start() {
      if (this.timer) return;
      this.runNow();
      this.timer = setInterval(() => this.runNow(), this.intervalMs);
      if (typeof this.timer.unref === 'function') this.timer.unref();
    },
    stop() {
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    },
  };

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      store: { designers: store.count('designers'), orders: store.count('orders'), messages: store.count('messages') },
      engine: { lastRun: engine.lastRun?.finishedAt || null, intervalMs: engine.intervalMs },
    });
  });

  // Auth surface: /api/auth/register and /login are public; /me and /profile
  // verify the bearer token themselves (see createAuthRouter) so the whole
  // router can be mounted before the global authenticate() middleware.
  app.use('/api/auth', createAuthRouter({ store, notifier, mailer }));

  const api = express.Router();
  api.use(authenticate(store));
  api.use('/dashboard', createDashboardRouter({ store }));
  api.use('/designers', createDesignersRouter({ store, notifier }));
  api.use('/portfolio', createPortfolioRouter({ store }));
  api.use('/clients', createClientsRouter({ store, io, notifier }));
  api.use('/orders', createOrdersRouter({ store, io, notifier }));
  api.use('/conversations', createMessagesRouter({ store, io, notifier }));
  api.use('/collections', createCollectionsRouter({ store }));
  api.use('/notifications', createNotificationsRouter({ store, io }));
  api.use('/uploads', createUploadsRouter({ uploadsDir }));
  api.use('/admin', createAdminRouter({ store, notifier }));
  api.use((req, res, next) => next(notFound('API endpoint not found.')));
  app.use('/api', api);

  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', fallthrough: true }));
  app.use(express.static(config.publicDir, { extensions: ['html'] }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(config.publicDir, 'index.html'));
  });
  app.use((req, res) => {
    res.status(404).json({ error: { message: 'Not found.' } });
  });
  app.use(errorHandler);

  return {
    app,
    httpServer,
    io,
    store,
    notifier,
    engine,
    mailer,
    async start(port = config.port, { runEngine = true } = {}) {
      await new Promise((resolve, reject) => {
        const onError = (error) => {
          httpServer.removeListener('listening', onListening);
          reject(error);
        };
        const onListening = () => {
          httpServer.removeListener('error', onError);
          resolve();
        };
        httpServer.once('error', onError);
        httpServer.once('listening', onListening);
        httpServer.listen(port);
      });
      if (runEngine) engine.start();
      const address = httpServer.address();
      return typeof address === 'object' && address ? address.port : port;
    },
    async stop() {
      engine.stop();
      await new Promise((resolve) => io.close(() => resolve()));
      if (httpServer.listening) {
        await new Promise((resolve) => httpServer.close(() => resolve()));
      }
      store.close();
    },
  };
}
