import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { connectDB, disconnectDB, isUsingMemoryDb } from './db/connect';
import { seedDatabase } from './db/seed';
import { ensureBootstrapAdmin } from './db/bootstrap';
import { demoAccountsAllowed, isIsolatedDemoDatabase } from './middleware/demoGuard';
import { User } from './models/User';
import { startSlaScheduler } from './services/slaJob';
import { initIntegratedDemo, shutdownIntegratedDemo } from './db/integratedDemo';
import { syncLgdSubdistrictDirectory } from './services/lgdDirectory';

async function main() {
  await connectDB();

  // Fail closed: production demo seeding is only allowed on a database whose
  // name contains "demo". This prevents demo mode running on production data.
  if (env.isProd && env.seedOnStart && !isIsolatedDemoDatabase()) {
    throw new Error(
      'Refusing to start demo mode in production: the configured MONGODB_URI database name does not contain "demo". Use a separate demo database.'
    );
  }

  // Production (non-demo) creates the first administrator from
  // BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD instead of seeding.
  if (env.isProd && !demoAccountsAllowed()) {
    const bootstrap = await ensureBootstrapAdmin();
    if (bootstrap.created) {
      // eslint-disable-next-line no-console
      console.log('[bootstrap] Initial administrator account created. Change its password after first login.');
    }
  }

  if (env.seedOnStart) {
    const userCount = await User.estimatedDocumentCount();
    if (userCount === 0) {
      // eslint-disable-next-line no-console
      console.log('[seed] Empty database found. Seeding JanTrack demo data...');
      await seedDatabase({ force: false });
    }
  }

  const app = createApp();
  const server = http.createServer(app);
  server.listen(env.port, env.host, () => {
    // eslint-disable-next-line no-console
    console.log(`[server] JanTrack API is running on http://${env.host}:${env.port}`);
    // eslint-disable-next-line no-console
    console.log(
      `[server] database=${isUsingMemoryDb() ? 'in-memory demo database' : 'MongoDB'} ai=${env.geminiApiKey ? 'gemini' : 'keyword fallback'}`
    );
  });

  // Keep the national tehsil/taluka/mandal directory available inside JanTrack.
  // This sync runs server-side; citizens never need to visit or upload from another site.
  if (!isUsingMemoryDb() && !isIsolatedDemoDatabase()) {
    void syncLgdSubdistrictDirectory()
      .then((result) => {
        // eslint-disable-next-line no-console
        console.log(result.skipped
          ? `[lgd] National sub-district directory already current (${result.total} records).`
          : `[lgd] National sub-district directory synced: ${result.total} records (${result.created} new, ${result.updated} updated).`);
      })
      .catch((error: any) => {
        // A temporary upstream outage must not prevent JanTrack from serving users.
        // eslint-disable-next-line no-console
        console.error('[lgd] Automatic directory sync failed; existing JanTrack localities remain available:', error?.message || error);
      });
  }

  startSlaScheduler();

  // Start the isolated demo database after the production server is listening.
  // A failure here never stops production; demo cards simply stay hidden.
  void initIntegratedDemo();

  const shutdown = async () => {
    server.close();
    await shutdownIntegratedDemo();
    await disconnectDB();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
