const Redis = require('ioredis');
const crypto = require('crypto');
const { REDIS_URL } = require('../queue/redis');

const redis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
});

const TTL_SECONDS = Math.max(300, Number(process.env.SCAN_BULK_TTL_SEC || 24 * 3600));

function executionId() {
  return `scanbulk-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

function metaKey(examId, execId) {
  return `scanbulk:${examId}:${execId}:meta`;
}

function batchKey(examId, execId, batchIndex) {
  return `scanbulk:${examId}:${execId}:batch:${batchIndex}`;
}

function activeKey(examId) {
  return `scanbulk:${examId}:active`;
}

function toInt(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function nowIso() {
  return new Date().toISOString();
}

function computeSummary(meta, batches) {
  const total = toInt(meta.totalBatches, 0);
  let done = 0;
  let failed = 0;
  let running = 0;
  let pending = 0;
  let processedFiles = 0;
  let failedFiles = 0;
  let uploadedFiles = 0;
  let durationSumMs = 0;
  let durationSamples = 0;

  for (const b of batches) {
    if (!b) continue;
    if (b.status === 'done') done++;
    else if (b.status === 'failed' || b.status === 'partial_failed') failed++;
    else if (b.status === 'running') running++;
    else pending++;

    processedFiles += toInt(b.doneCount, 0);
    failedFiles += toInt(b.failedCount, 0);
    uploadedFiles += toInt(b.itemCount, 0);

    const d = Number(b.durationMs);
    if (Number.isFinite(d) && d > 0) {
      durationSumMs += d;
      durationSamples += 1;
    }
  }

  const avgBatchMs = durationSamples ? durationSumMs / durationSamples : 0;
  const remaining = Math.max(0, total - done - failed);
  const etaMs = avgBatchMs > 0 ? remaining * avgBatchMs : null;

  return {
    totalBatches: total,
    doneBatches: done,
    failedBatches: failed,
    runningBatches: running,
    pendingBatches: pending,
    uploadedFiles,
    processedFiles,
    failedFiles,
    etaMs,
  };
}

async function startExecution({
  examId,
  totalFiles,
  batchSize,
  totalBatches,
  analyze = false,
}) {
  const execId = executionId();
  const payload = {
    executionId: execId,
    examId: String(examId),
    status: 'active',
    totalFiles: toInt(totalFiles, 0),
    batchSize: toInt(batchSize, 0),
    totalBatches: toInt(totalBatches, 0),
    analyze: !!analyze,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    startedAt: nowIso(),
    finishedAt: '',
  };

  await redis.multi()
    .set(metaKey(examId, execId), JSON.stringify(payload), 'EX', TTL_SECONDS)
    .set(activeKey(examId), execId, 'EX', TTL_SECONDS)
    .exec();

  return payload;
}

async function getMeta(examId, execId) {
  const raw = await redis.get(metaKey(examId, execId));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

async function setMeta(examId, execId, patch = {}) {
  const current = await getMeta(examId, execId);
  if (!current) return null;
  const next = {
    ...current,
    ...(patch || {}),
    updatedAt: nowIso(),
  };
  await redis.multi()
    .set(metaKey(examId, execId), JSON.stringify(next), 'EX', TTL_SECONDS)
    .set(activeKey(examId), execId, 'EX', TTL_SECONDS)
    .exec();
  return next;
}

async function getBatch(examId, execId, batchIndex) {
  const raw = await redis.get(batchKey(examId, execId, batchIndex));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

async function setBatch(examId, execId, batchIndex, batchData) {
  const key = batchKey(examId, execId, batchIndex);
  await redis.multi()
    .set(key, JSON.stringify(batchData || {}), 'EX', TTL_SECONDS)
    .set(activeKey(examId), execId, 'EX', TTL_SECONDS)
    .exec();
  return batchData;
}

async function listBatches(examId, execId, totalBatches) {
  const total = Math.max(0, toInt(totalBatches, 0));
  if (!total) return [];
  const keys = Array.from({ length: total }, (_, i) => batchKey(examId, execId, i));
  const raws = await redis.mget(keys);
  return raws.map((raw) => {
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  });
}

async function getExecution(examId, execId) {
  const meta = await getMeta(examId, execId);
  if (!meta) return null;
  const batches = await listBatches(examId, execId, meta.totalBatches);
  const summary = computeSummary(meta, batches);

  const status = meta.status === 'stopped'
    ? 'stopped'
    : summary.doneBatches === summary.totalBatches
      ? 'completed'
      : summary.failedBatches > 0
        ? 'partial_failed'
        : summary.runningBatches > 0
          ? 'active'
          : meta.status || 'active';

  const execution = {
    ...meta,
    status,
    summary,
    batches: batches.filter((b) => !!b),
  };
  return execution;
}

async function getActiveExecution(examId) {
  const execId = await redis.get(activeKey(examId));
  if (!execId) return null;
  const execution = await getExecution(examId, execId);
  if (!execution) {
    await redis.del(activeKey(examId));
    return null;
  }
  return execution;
}

async function markStopped(examId, execId) {
  return setMeta(examId, execId, {
    status: 'stopped',
    finishedAt: nowIso(),
  });
}

module.exports = {
  startExecution,
  getExecution,
  getActiveExecution,
  setMeta,
  getMeta,
  getBatch,
  setBatch,
  markStopped,
};
