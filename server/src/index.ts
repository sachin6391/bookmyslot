import http from 'node:http';
import { env } from './config/env';
import { paymentsUnavailableReason } from './config/razorpay';
import { connectDB, disconnectDB } from './config/db';
import { closeRedis } from './config/redis';
import { createApp } from './app';
import { closeQueue } from './jobs/queue';
import { startWorker } from './jobs/worker';
import { closeSocket, initSocket } from './sockets';

async function main() {
  await connectDB();
  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);
  // One process runs API + worker (fits a single free Render instance). Set RUN_WORKER=false to split them.
  const worker = process.env.RUN_WORKER === 'false' ? null : startWorker();

  server.listen(env.PORT, () => console.log(`API running on http://localhost:${env.PORT}`));
  const paymentsOff = paymentsUnavailableReason();
  if (paymentsOff) console.warn(`[payments] ${paymentsOff}. Paid services can't be booked until then.`);

  const shutdown = async (signal: string) => {
    console.log(`${signal} received, shutting down`);
    server.close();
    await closeSocket();
    await worker?.close();
    await closeQueue();
    await closeRedis();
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
