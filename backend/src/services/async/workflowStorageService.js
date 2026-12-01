const fs = require('fs');
const path = require('path');

const STORAGE_ROOT = process.env.AMC_STORAGE_ROOT || '/storage/exams';

function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  return p;
}

function examRoot(examId) {
  return path.join(STORAGE_ROOT, String(examId));
}

function masterDir(examId) {
  return path.join(examRoot(examId), 'master');
}

function batchesRoot(examId) {
  return path.join(examRoot(examId), 'batches');
}

function batchDir(examId, batchKey) {
  return path.join(batchesRoot(examId), batchKey);
}

function scansDir(examId) {
  return path.join(examRoot(examId), 'scans');
}

function exportsDir(examId) {
  return path.join(examRoot(examId), 'exports');
}

function logsDir(examId) {
  return path.join(examRoot(examId), 'logs');
}

function initExamTree(examId) {
  const root = ensureDir(examRoot(examId));
  const master = ensureDir(masterDir(examId));
  const batches = ensureDir(batchesRoot(examId));
  const scans = ensureDir(scansDir(examId));
  const exportsPath = ensureDir(exportsDir(examId));
  const logs = ensureDir(logsDir(examId));

  return { root, master, batches, scans, exports: exportsPath, logs };
}

function listFilesSafe(dir, exts = null) {
  if (!fs.existsSync(dir)) return [];
  const all = fs.readdirSync(dir)
    .filter((f) => {
      if (!exts || !exts.length) return true;
      const ext = path.extname(f).toLowerCase();
      return exts.includes(ext);
    })
    .sort();
  return all;
}

module.exports = {
  STORAGE_ROOT,
  ensureDir,
  examRoot,
  masterDir,
  batchesRoot,
  batchDir,
  scansDir,
  exportsDir,
  logsDir,
  initExamTree,
  listFilesSafe,
};
