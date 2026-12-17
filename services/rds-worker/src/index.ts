import dotenv from 'dotenv';
import { createRdsWorker, MockEnrollmentGateway } from './worker';

dotenv.config();

const GATEWAY_KIND = (process.env.RDS_GATEWAY || 'mock').toLowerCase();

/**
 * Gateway selection lives here, in the composition root for this process.
 * Set RDS_GATEWAY=mock (default) until a real RDS integration is available.
 */
const gateway = new MockEnrollmentGateway('accept');

console.log('[SmartAdvisor RDS Worker] Initializing worker...');
console.log(`[SmartAdvisor RDS Worker] Gateway: ${GATEWAY_KIND}`);

const worker = createRdsWorker(undefined, gateway);

worker.on('completed', (job) => {
  console.log(`[RDS Worker] Job ${job.id} completed:`, job.returnvalue);
});

worker.on('failed', (job, err) => {
  console.error(`[RDS Worker] Job ${job?.id} failed with error:`, err.message);
});

worker.run().then(() => {
  console.log('[SmartAdvisor RDS Worker] Worker is actively listening for jobs.');
});
