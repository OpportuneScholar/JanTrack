import mongoose from 'mongoose';
import { env } from '../config/env';

let memoryServer: { getUri: (dbName?: string) => string; stop: () => Promise<boolean> } | null = null;

export function isUsingMemoryDb(): boolean {
  return memoryServer !== null;
}

/**
 * Connects to MongoDB.
 * - If MONGODB_URI is set, that database (for example MongoDB Atlas) is used.
 * - If it is not set, development and test environments use an in-memory MongoDB
 *   engine as an explicitly labelled fallback. Production requires MONGODB_URI.
 */
export async function connectDB(uriOverride?: string): Promise<string> {
  let uri = uriOverride || env.mongodbUri;

  if (!uri) {
    if (env.isProd) {
      throw new Error('MONGODB_URI must be set in production.');
    }
    // Dynamic import keeps the download/start lazy for Atlas users.
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = (await MongoMemoryServer.create({ instance: { dbName: 'jantrack' } })) as unknown as {
      getUri: (dbName?: string) => string;
      stop: () => Promise<boolean>;
    };
    uri = memoryServer.getUri('jantrack');
    // eslint-disable-next-line no-console
    console.warn(
      '[db] MONGODB_URI is not set. Using the JanTrack in-memory development database. ' +
        'This is a demo fallback: data is lost when the server stops.'
    );
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  return uri;
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
