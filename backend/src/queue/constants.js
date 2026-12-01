const AMC_STAGE_QUEUE = 'amc-stage-workflow';
const AMC_BATCH_QUEUE = 'amc-batch-workflow';

const DEFAULT_BATCH_SIZE = parseInt(process.env.AMC_BATCH_SIZE || '100', 10);
const DEFAULT_SCAN_BATCH_SIZE = parseInt(process.env.AMC_SCAN_BATCH_SIZE || '100', 10);

module.exports = {
  AMC_STAGE_QUEUE,
  AMC_BATCH_QUEUE,
  DEFAULT_BATCH_SIZE,
  DEFAULT_SCAN_BATCH_SIZE,
};
