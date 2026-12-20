import http from 'node:http';
import { env } from './config/env';
import { connectDB, disconnectDB } from './config/db';
import { createApp } from './app';

async function main() {
  await connectDB();
  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.PORT, () => console.log(`API running on http://localhost:${env.PORT}`));

  const shutdown = async (signal: string) => {
    console.log(`${signal} received, shutting down`);
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Failed to start server', err);
  process.exit(1);
});
