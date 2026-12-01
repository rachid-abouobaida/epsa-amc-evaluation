/**
 * Scanner HP ScanJet Enterprise Flow N6600 – eSCL pull-scan routes
 *
 * GET    /api/scanner/settings             – Lire la configuration
 * PUT    /api/scanner/settings             – Mettre à jour la configuration
 * GET    /api/scanner/status               – Tester la connectivité du scanner
 * GET    /api/scanner/capabilities         – Capacités eSCL du scanner
 * POST   /api/scanner/scan                 – Lancer un scan (eSCL)
 * GET    /api/scanner/files                – Lister les fichiers du répertoire
 * GET    /api/scanner/files/:fname/preview – Prévisualiser un fichier
 * GET    /api/scanner/files/:fname/download– Télécharger un fichier
 * DELETE /api/scanner/files/:fname         – Supprimer un fichier
 */

const router      = require('express').Router();
const fs          = require('fs');
const path        = require('path');
const { execFile } = require('child_process');
const axios       = require('axios');

// ─── Config persistante ────────────────────────────────────────────────────────
const AMC_PROJECTS_DIR = process.env.AMC_PROJECTS_DIR || '/amc-projects';
const SETTINGS_FILE    = path.join(AMC_PROJECTS_DIR, 'scanner-settings.json');

const DEFAULT_SETTINGS = {
  scannerIp:    process.env.SCANNER_IP        || '192.168.130.97',
  filesDir:     process.env.SCANNER_FILES_DIR || '/scanner-files',
  defaultDpi:   300,
  defaultColor:  'RGB24',          // RGB24 | Grayscale8 | BlackAndWhite1
  defaultSource: 'Platen',         // Platen | Feeder
  defaultFormat: 'application/pdf',
  // SMB destination
  smbEnabled:  false,
  smbHost:     '192.168.130.96',
  smbShare:    'scanner',
  smbUser:     '',
  smbPassword: '',
  smbDomain:   'WORKGROUP',
};

function loadSettings() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) };
    }
  } catch (_) { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
}

function saveSettings(s) {
  fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2), 'utf8');
}

// ─── Sécurité : valider le nom de fichier ──────────────────────────────────────
function safeName(fname) {
  const base = path.basename(fname);
  if (!base || base.startsWith('.') || /[/\\]/.test(fname)) return null;
  return base;
}

// Validate a relative sub-path like "dossier/sous-dossier" (no .. allowed)
function safePath(p, baseDir) {
  const resolved = path.resolve(baseDir, p);
  if (!resolved.startsWith(path.resolve(baseDir) + path.sep) &&
       resolved !== path.resolve(baseDir)) return null;
  return resolved;
}

// ─── GET /api/scanner/settings ────────────────────────────────────────────────
router.get('/settings', (_req, res) => {
  res.json(loadSettings());
});

// ─── PUT /api/scanner/settings ────────────────────────────────────────────────
router.put('/settings', (req, res) => {
  const current = loadSettings();
  const allowed = [
    'scannerIp', 'filesDir', 'defaultDpi', 'defaultColor', 'defaultSource', 'defaultFormat',
    'smbEnabled', 'smbHost', 'smbShare', 'smbUser', 'smbPassword', 'smbDomain',
  ];
  const updated = { ...current };
  for (const key of allowed) {
    if (req.body[key] !== undefined) updated[key] = req.body[key];
  }
  // Basic IP validation
  if (!/^[\d.]+$/.test(updated.scannerIp)) {
    return res.status(400).json({ error: 'Invalid scanner IP address' });
  }
  if (updated.smbHost && !/^[\w.\-]+$/.test(updated.smbHost)) {
    return res.status(400).json({ error: 'Invalid SMB host' });
  }
  saveSettings(updated);
  res.json(updated);
});

// ─── GET /api/scanner/status ──────────────────────────────────────────────────
router.get('/status', async (_req, res) => {
  const cfg = loadSettings();
  try {
    const resp = await axios.get(
      `http://${cfg.scannerIp}/eSCL/ScannerStatus`,
      { timeout: 5000, headers: { Accept: 'application/xml, text/xml, */*' } }
    );
    res.json({ online: true, ip: cfg.scannerIp, raw: resp.data });
  } catch (err) {
    res.json({ online: false, ip: cfg.scannerIp, error: err.message });
  }
});

// ─── GET /api/scanner/capabilities ───────────────────────────────────────────
router.get('/capabilities', async (_req, res) => {
  const cfg = loadSettings();
  try {
    const resp = await axios.get(
      `http://${cfg.scannerIp}/eSCL/ScannerCapabilities`,
      { timeout: 8000, headers: { Accept: 'application/xml, text/xml, */*' } }
    );
    res.set('Content-Type', 'application/xml');
    res.send(resp.data);
  } catch (err) {
    res.status(502).json({ error: `Cannot reach scanner at ${cfg.scannerIp}: ${err.message}` });
  }
});

// ─── SMB copy helper ──────────────────────────────────────────────────────────
// Copies a local file to an SMB share using smbclient (installed in container).
function copyToSmb(cfg, localPath, remoteName) {
  return new Promise((resolve, reject) => {
    if (!cfg.smbEnabled || !cfg.smbHost || !cfg.smbShare) return resolve(null);

    const share = `//${cfg.smbHost}/${cfg.smbShare}`;
    // Credentials: DOMAIN\user%password  or  %  for guest/anonymous
    const credentials = cfg.smbUser
      ? `${cfg.smbDomain ? cfg.smbDomain + '\\' : ''}${cfg.smbUser}%${cfg.smbPassword || ''}`
      : '%';

    // Do NOT quote the paths inside the -c command string – smbclient's own
    // command parser does not handle shell-style quotes and may exit non-zero.
    // Our filenames are safe (no spaces): scan_<timestamp>_p01.jpg
    const args = [share, '-U', credentials, '-c', `put ${localPath} ${remoteName}`];

    execFile('smbclient', args, { timeout: 30000 }, (err, stdout, stderr) => {
      const combined = stdout + stderr;
      // smbclient outputs "putting file …" on a successful transfer.
      // It may still exit with non-zero due to unrelated informational messages.
      const transferred = /putting file/i.test(combined);

      if (transferred) {
        // File was actually transferred – treat any non-zero code as a warning only.
        if (err) {
          console.warn(`[Scanner/SMB] ${remoteName} transferred but smbclient exited non-zero – ignoring`);
        } else {
          console.log(`[Scanner/SMB] Copied ${remoteName} → ${share}`);
        }
        return resolve(remoteName);
      }

      // No "putting file" – a genuine failure occurred.
      const detail = stderr.trim() || stdout.trim() || (err && err.message) || 'unknown error';
      console.error(`[Scanner/SMB] Failed to copy ${remoteName}: ${detail}`);
      reject(new Error(`SMB copy failed for ${remoteName}: ${detail}`));
    });
  });
}

// ─── POST /api/scanner/scan ───────────────────────────────────────────────────
// Multi-page eSCL: loops NextDocument until 404 (end of document).
// Each page is saved locally; for multi-page PDF the pages are merged with gs.
// Files are optionally copied to the configured SMB share.
router.post('/scan', async (req, res) => {
  const cfg = loadSettings();
  const {
    dpi    = cfg.defaultDpi,
    color  = cfg.defaultColor,
    source = cfg.defaultSource,
    format = cfg.defaultFormat,
  } = req.body || {};

  // Ensure local destination directory exists
  const destDir = cfg.filesDir;
  try {
    fs.mkdirSync(destDir, { recursive: true });
  } catch (e) {
    return res.status(500).json({ error: `Cannot create output directory: ${e.message}` });
  }

  const ext       = format === 'application/pdf' ? 'pdf' : 'jpg';
  const timestamp = Date.now();

  // eSCL ScanSettings XML (no <scan:Intent> – causes 503 on N6600)
  const xmlBody = `<?xml version="1.0" encoding="UTF-8"?>
<scan:ScanSettings
  xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03"
  xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
  <pwg:Version>2.63</pwg:Version>
  <pwg:InputSource>${source}</pwg:InputSource>
  <scan:XResolution>${dpi}</scan:XResolution>
  <scan:YResolution>${dpi}</scan:YResolution>
  <scan:ColorMode>${color}</scan:ColorMode>
  <scan:DocumentFormatExt>${format}</scan:DocumentFormatExt>
</scan:ScanSettings>`;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ── Step 1: Create scan job (retry on 503 warm-up) ────────────────────────
  let jobLocation;
  let lastJobError;

  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const jobResp = await axios.post(
        `http://${cfg.scannerIp}/eSCL/ScanJobs`,
        xmlBody,
        {
          headers: { 'Content-Type': 'application/xml' },
          maxRedirects: 0,
          validateStatus: (s) => s === 201 || s === 302 || s === 503,
          timeout: 15000,
        }
      );

      if (jobResp.status === 503) {
        lastJobError = `Scanner busy (503) – attempt ${attempt}/6`;
        console.warn(`[Scanner] ${lastJobError}`);
        if (attempt < 6) await sleep(3000);
        continue;
      }

      jobLocation = jobResp.headers['location'];
      if (!jobLocation) throw new Error('No Location header in scanner response');
      if (!jobLocation.startsWith('http')) jobLocation = `http://${cfg.scannerIp}${jobLocation}`;
      lastJobError = null;
      break;
    } catch (err) {
      lastJobError = err.message;
      if (attempt < 6) await sleep(3000);
    }
  }

  if (!jobLocation) {
    return res.status(502).json({ error: `Failed to create scan job: ${lastJobError}` });
  }

  // ── Step 2: Multi-page loop – fetch NextDocument until 404 ───────────────
  // eSCL semantics:
  //   200  → a page is ready; save it and loop immediately for the next
  //   503  → scanner is still scanning; wait and retry
  //   404  → no more pages (end of document)
  const savedFiles    = [];
  let   pageIndex     = 0;
  let   consecutive503 = 0;
  const MAX_503       = 15;  // 15 × 2 s = 30 s max wait per page

  while (true) {
    let docResp;
    try {
      docResp = await axios.get(`${jobLocation}/NextDocument`, {
        responseType: 'arraybuffer',
        timeout: 60000,
        validateStatus: (s) => s === 200 || s === 404 || s === 503,
      });
    } catch (err) {
      console.error(`[Scanner] Connection error fetching page ${pageIndex + 1}: ${err.message}`);
      break;
    }

    if (docResp.status === 200) {
      consecutive503 = 0;
      pageIndex++;
      const pageName = `scan_${timestamp}_p${String(pageIndex).padStart(2, '0')}.${ext}`;
      const pagePath = path.join(destDir, pageName);
      fs.writeFileSync(pagePath, Buffer.from(docResp.data));
      const stat = fs.statSync(pagePath);
      console.log(`[Scanner] Page ${pageIndex}: ${pageName} (${stat.size} B)`);
      savedFiles.push({ name: pageName, size: stat.size, path: pagePath });
      continue; // try for the next page immediately
    }

    if (docResp.status === 404) {
      console.log(`[Scanner] End of document after ${pageIndex} page(s)`);
      break;
    }

    // 503 – scanner still working on the current page
    consecutive503++;
    console.warn(`[Scanner] Not ready (503), retry ${consecutive503}/${MAX_503}`);
    if (consecutive503 >= MAX_503) {
      console.error('[Scanner] Timed out waiting for page from scanner');
      break;
    }
    await sleep(2000);
  }

  if (savedFiles.length === 0) {
    return res.status(502).json({ error: 'No pages received from the scanner' });
  }

  // ── Step 3: Merge into a single PDF if multi-page PDF scan ───────────────
  if (ext === 'pdf' && savedFiles.length > 1) {
    const mergedName = `scan_${timestamp}.pdf`;
    const mergedPath = path.join(destDir, mergedName);
    await new Promise((resolve) => {
      execFile('gs', [
        '-dBATCH', '-dNOPAUSE', '-q',
        '-sDEVICE=pdfwrite',
        `-sOutputFile=${mergedPath}`,
        ...savedFiles.map(f => f.path),
      ], { timeout: 60000 }, (err) => {
        if (err) {
          console.error(`[Scanner] PDF merge failed: ${err.message} – keeping individual pages`);
        } else {
          savedFiles.forEach(f => { try { fs.unlinkSync(f.path); } catch (_) {} });
          const stat = fs.statSync(mergedPath);
          savedFiles.length = 0;
          savedFiles.push({ name: mergedName, size: stat.size, path: mergedPath });
          console.log(`[Scanner] Merged ${pageIndex} pages → ${mergedName}`);
        }
        resolve();
      });
    });
  }

  // ── Step 4: Copy to SMB share (if configured) ────────────────────────────
  const smbErrors = [];
  if (cfg.smbEnabled) {
    for (const f of savedFiles) {
      try { await copyToSmb(cfg, f.path, f.name); }
      catch (e) { smbErrors.push(e.message); }
    }
  }

  res.json({
    ok:        true,
    pages:     savedFiles.length,
    files:     savedFiles.map(f => ({ name: f.name, size: f.size })),
    filename:  savedFiles[0].name,   // convenience alias used by frontend notify
    smbErrors: smbErrors.length ? smbErrors : undefined,
  });
});

// ─── GET /api/scanner/files ───────────────────────────────────────────────────
// Query param: ?folder=subdir  (relative to filesDir, empty = root)
router.get('/files', (_req, res) => {
  const cfg    = loadSettings();
  const folder = (_req.query.folder || '').replace(/^\/+/, '');
  const base   = cfg.filesDir;
  const dir    = folder ? safePath(folder, base) : base;
  if (!dir) return res.status(400).json({ error: 'Invalid folder path' });
  if (!fs.existsSync(dir)) return res.json([]);

  const ALLOWED_EXT = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.tif', '.tiff']);
  try {
    const entries = fs.readdirSync(dir).reduce((acc, f) => {
      if (f.startsWith('.')) return acc;
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        acc.push({ name: f, type: 'folder', mtime: stat.mtime.toISOString(), size: 0, ext: '' });
      } else if (ALLOWED_EXT.has(path.extname(f).toLowerCase())) {
        acc.push({
          name:  f,
          type:  'file',
          size:  stat.size,
          mtime: stat.mtime.toISOString(),
          ext:   path.extname(f).toLowerCase().slice(1),
        });
      }
      return acc;
    }, []);
    // Folders first, then files, both sorted by name
    entries.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    res.json(entries);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── POST /api/scanner/folders ────────────────────────────────────────────────
// Body: { name, parent? }
router.post('/folders', (req, res) => {
  const cfg    = loadSettings();
  const name   = safeName(req.body.name);
  const parent = (req.body.parent || '').replace(/^\/+/, '');
  if (!name) return res.status(400).json({ error: 'Invalid folder name' });
  const base   = cfg.filesDir;
  const target = parent ? safePath(path.join(parent, name), base) : path.join(base, name);
  if (!target) return res.status(400).json({ error: 'Invalid path' });
  if (fs.existsSync(target)) return res.status(409).json({ error: 'Already exists' });
  fs.mkdirSync(target, { recursive: true });
  res.json({ ok: true, name });
});

// ─── PATCH /api/scanner/rename ────────────────────────────────────────────────
// Rename a file or folder
// Body: { from: "rel/path/old", to: "rel/path/new" }
router.patch('/rename', (req, res) => {
  const cfg  = loadSettings();
  const base = cfg.filesDir;
  const from = safePath((req.body.from || '').replace(/^\/+/, ''), base);
  const to   = safePath((req.body.to   || '').replace(/^\/+/, ''), base);
  if (!from || !to) return res.status(400).json({ error: 'Invalid path' });
  if (!fs.existsSync(from)) return res.status(404).json({ error: 'Source not found' });
  if (fs.existsSync(to))   return res.status(409).json({ error: 'Destination already exists' });
  fs.renameSync(from, to);
  res.json({ ok: true });
});

// ─── DELETE /api/scanner/folders ─────────────────────────────────────────────
// Body: { folder: "relative/path" }
router.delete('/folders', (req, res) => {
  const cfg    = loadSettings();
  const base   = cfg.filesDir;
  const folder = (req.body.folder || '').replace(/^\/+/, '');
  const target = safePath(folder, base);
  if (!target) return res.status(400).json({ error: 'Invalid folder path' });
  if (target === path.resolve(base)) return res.status(400).json({ error: 'Cannot delete root' });
  if (!fs.existsSync(target)) return res.status(404).json({ error: 'Folder not found' });
  fs.rmSync(target, { recursive: true, force: true });
  res.json({ ok: true });
});

// ─── GET /api/scanner/files/:fname/preview ────────────────────────────────────
// :fname may be URL-encoded relative path like "folder%2Ffile.pdf"
router.get('/files/:fname/preview', (req, res) => {
  const cfg  = loadSettings();
  const rel  = decodeURIComponent(req.params.fname);
  const full = safePath(rel, cfg.filesDir);
  if (!full) return res.status(400).json({ error: 'Invalid path' });
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory())
    return res.status(404).json({ error: 'File not found' });
  res.sendFile(full, { headers: { 'Content-Disposition': 'inline' } });
});

// ─── GET /api/scanner/files/:fname/download ───────────────────────────────────
router.get('/files/:fname/download', (req, res) => {
  const cfg  = loadSettings();
  const rel  = decodeURIComponent(req.params.fname);
  const full = safePath(rel, cfg.filesDir);
  if (!full) return res.status(400).json({ error: 'Invalid path' });
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'File not found' });
  res.download(full, path.basename(full));
});

// ─── DELETE /api/scanner/files/:fname ────────────────────────────────────────
router.delete('/files/:fname', (req, res) => {
  const cfg  = loadSettings();
  const rel  = decodeURIComponent(req.params.fname);
  const full = safePath(rel, cfg.filesDir);
  if (!full) return res.status(400).json({ error: 'Invalid path' });
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'File not found' });
  fs.unlinkSync(full);
  res.json({ ok: true, deleted: path.basename(full) });
});

module.exports = router;
