import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { DEMO_ACCOUNTS } from './db/seed.js';
import { AUTOMATION_RULES } from './lib/engine.js';
import { createApplication } from './lib/server.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createClientsRouter } from './routes/clients.routes.js';
import { createCollectionsRouter } from './routes/collections.routes.js';
import { createDashboardRouter } from './routes/dashboard.routes.js';
import { createDesignersRouter } from './routes/designers.routes.js';
import { createMessagesRouter } from './routes/messages.routes.js';
import { createNotificationsRouter } from './routes/notifications.routes.js';
import { createOrdersRouter } from './routes/orders.routes.js';
import { createPortfolioRouter } from './routes/portfolio.routes.js';
import { createUploadsRouter } from './routes/uploads.routes.js';

export { createApplication };

// Mounted here as well so the full module graph (every route factory) is
// statically visible to tooling starting from the CLI entry point.
export const routeFactories = Object.freeze({
  createAdminRouter,
  createAuthRouter,
  createClientsRouter,
  createCollectionsRouter,
  createDashboardRouter,
  createDesignersRouter,
  createMessagesRouter,
  createNotificationsRouter,
  createOrdersRouter,
  createPortfolioRouter,
  createUploadsRouter,
});

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const application = createApplication();
  application
    .start()
    .then((port) => {
      console.log('');
      console.log('  MME COUTURE HUB');
      console.log(`  Atelier platform running at http://localhost:${port}`);
      console.log('');
      console.log('  Demo accounts (password: Passw0rd!23)');
      for (const account of DEMO_ACCOUNTS) {
        console.log(`   - ${account.role.padEnd(18)} ${account.email}`);
      }
      console.log('');
      console.log('  Atelier invite codes: NOOR-2026 · MORI-2026');
      console.log(
        '  Account email:',
        application.mailer.enabled
          ? `Resend · from ${application.mailer.from}`
          : 'disabled — reset links are shown on screen (set RESEND_API_KEY + MAIL_FROM to send real email)',
      );
      console.log('  Automation engine:', `${AUTOMATION_RULES.length} rules`, `· every ${Math.round(config.engineIntervalMs / 1000)}s`);
      console.log('');
    })
    .catch((error) => {
      console.error('Unable to start Madame Couture Hub:', error);
      process.exitCode = 1;
    });

  const shutdown = async (signal) => {
    console.log(`\n[hub] received ${signal}, shutting down…`);
    await application.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}
