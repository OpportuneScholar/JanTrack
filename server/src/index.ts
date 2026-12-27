import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { connectDB, disconnectDB, isUsingMemoryDb } from './db/connect';
import { seedDatabase } from './db/seed';
import { ensureBootstrapAdmin } from './db/bootstrap';
import { User } from './models/User';
import { startSlaScheduler } from './services/slaJob';

async function main() {
  await connectDB();

  // Production never seeds demo accounts. The first administrator is created
  // from BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD instead.
  if (env.isProd && !env.demoMode) {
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

  startSlaScheduler();

  const shutdown = async () => {
    server.close();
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
