// Standalone worker process (optional): `node dist/worker.js` with RUN_WORKER=false on the API.
import { connectDB } from './config/db';
import { startWorker } from './jobs/worker';

connectDB()
  .then(() => startWorker())
  .catch((err) => {
    console.error('Worker failed to start', err);
    process.exit(1);
  });
