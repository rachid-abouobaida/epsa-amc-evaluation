const { Queue, QueueEvents } = require('bullmq');
const { AMC_STAGE_QUEUE, AMC_BATCH_QUEUE } = require('./constants');
const { bullConnection } = require('./redis');

const defaultJobOpts = {
  attempts: parseInt(process.env.AMC_JOB_ATTEMPTS || '3', 10),
  backoff: {
    type: 'exponential',
    delay: parseInt(process.env.AMC_JOB_BACKOFF_MS || '5000', 10),
  },
  removeOnComplete: {
    age: 7 * 24 * 3600,
    count: 5000,
  },
  removeOnFail: {
    age: 14 * 24 * 3600,
    count: 10000,
  },
};

const amcStageQueue = new Queue(AMC_STAGE_QUEUE, {
  connection: bullConnection,
  defaultJobOptions: defaultJobOpts,
});

const amcBatchQueue = new Queue(AMC_BATCH_QUEUE, {
  connection: bullConnection,
  defaultJobOptions: defaultJobOpts,
});

const amcStageQueueEvents = new QueueEvents(AMC_STAGE_QUEUE, {
  connection: bullConnection,
});

const amcBatchQueueEvents = new QueueEvents(AMC_BATCH_QUEUE, {
  connection: bullConnection,
});

async function getQueueJobStatus(queue, queueName, jobId) {
  const job = await queue.getJob(jobId);
  if (!job) {
    return {
      queue: queueName,
      jobId,
      exists: false,
      state: 'missing',
    };
  }

  const state = await job.getState();
  return {
    queue: queueName,
    jobId: job.id,
    exists: true,
    name: job.name,
    state,
    progress: job.progress || 0,
    attemptsMade: job.attemptsMade,
    failedReason: job.failedReason || null,
    returnvalue: job.returnvalue || null,
    timestamp: job.timestamp,
    processedOn: job.processedOn || null,
    finishedOn: job.finishedOn || null,
  };
}

module.exports = {
  amcStageQueue,
  amcBatchQueue,
  amcStageQueueEvents,
  amcBatchQueueEvents,
  getQueueJobStatus,
};
