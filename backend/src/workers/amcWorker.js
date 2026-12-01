require('dotenv').config();
const { Worker } = require('bullmq');
const { bullConnection } = require('../queue/redis');
const { AMC_STAGE_QUEUE, AMC_BATCH_QUEUE } = require('../queue/constants');
const {
  processStageJob,
  processBatchJob,
} = require('../services/async/amcAsyncWorkflowService');
const { ensureAsyncSchema } = require('../services/async/asyncJobService');

const stageConcurrency = Math.max(1, Number(process.env.AMC_STAGE_WORKER_CONCURRENCY || 1));
const batchConcurrency = Math.max(1, Number(process.env.AMC_BATCH_WORKER_CONCURRENCY || 4));

function bindEvents(worker, tag) {
  worker.on('ready', () => {
    console.log(`[${tag}] ready`);
  });

  worker.on('completed', (job) => {
    console.log(`[${tag}] completed job=${job.id} name=${job.name}`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[${tag}] failed job=${job?.id} name=${job?.name}: ${err.message}`);
  });

  worker.on('error', (err) => {
    console.error(`[${tag}] worker error: ${err.message}`);
  });
}

async function startWorkers() {
  await ensureAsyncSchema();
  console.log('[worker] async schema ready');

  const stageWorker = new Worker(
    AMC_STAGE_QUEUE,
    async (job) => processStageJob(job),
    {
      connection: bullConnection,
      concurrency: stageConcurrency,
      lockDuration: 30 * 60 * 1000,
      stalledInterval: 60 * 1000,
    }
  );

  const batchWorker = new Worker(
    AMC_BATCH_QUEUE,
    async (job) => processBatchJob(job),
    {
      connection: bullConnection,
      concurrency: batchConcurrency,
      lockDuration: 30 * 60 * 1000,
      stalledInterval: 60 * 1000,
    }
  );

  bindEvents(stageWorker, 'stage-worker');
  bindEvents(batchWorker, 'batch-worker');

  async function shutdown() {
    console.log('[worker] shutdown signal received');
    await Promise.allSettled([
      stageWorker.close(),
      batchWorker.close(),
    ]);
    process.exit(0);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  console.log('[worker] AMC BullMQ workers started', {
    stageQueue: AMC_STAGE_QUEUE,
    batchQueue: AMC_BATCH_QUEUE,
    stageConcurrency,
    batchConcurrency,
  });
}

startWorkers().catch((err) => {
  console.error('[worker] startup failed:', err.message);
  process.exit(1);
});
