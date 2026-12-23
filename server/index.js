import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import chokidar from 'chokidar';
import { WebSocketServer } from 'ws';
import { compileProject, detectCompilers, extractZipSafely } from './compiler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const WORKSPACE_DIR = path.join(ROOT_DIR, 'workspace');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PORT = Number(process.env.PORT || 3141);

// Ensure workspace exists with a clean starter resume
fs.mkdirSync(WORKSPACE_DIR, { recursive: true });

const TEXT_EXTENSIONS = new Set([
  '.tex',
  '.bib',
  '.cls',
  '.sty',
  '.bst',
  '.cfg',
  '.def',
  '.txt',
  '.md',
  '.json',
  '.csv',
  '.log',
]);

function safeResolveWorkspace(relPath) {
  const cleaned = String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  const resolved = path.resolve(WORKSPACE_DIR, cleaned);
  if (!resolved.startsWith(WORKSPACE_DIR)) {
    throw new Error('Invalid file path');
  }
  return { resolved, rel: path.relative(WORKSPACE_DIR, resolved).replace(/\\/g, '/') };
}

function buildFileTree(dir, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const folders = [];
  const files = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === '.build') continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      folders.push({
        name: entry.name,
        path: rel,
        type: 'folder',
        children: buildFileTree(full, baseDir),
      });
    } else {
      const stat = fs.statSync(full);
      const ext = path.extname(entry.name).toLowerCase();
      files.push({
        name: entry.name,
        path: rel,
        type: 'file',
        ext,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        isText: TEXT_EXTENSIONS.has(ext) || ext === '',
      });
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));
  return [...folders, ...files];
}

function findDefaultMainFile() {
  const tree = buildFileTree(WORKSPACE_DIR);
  const flat = [];
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.type === 'file') flat.push(n);
      else walk(n.children);
    }
  };
  walk(tree);
  const texFiles = flat.filter((f) => f.ext === '.tex');
  return (
    texFiles.find((f) => f.name.toLowerCase() === 'resume.tex')?.path ||
    texFiles.find((f) => f.name.toLowerCase() === 'main.tex')?.path ||
    texFiles[0]?.path ||
    null
  );
}

// Track recent self-saves so chokidar doesn't echo them back as "external AI edit"
const selfWriteTimestamps = new Map();
function markSelfWrite(relPath) {
  selfWriteTimestamps.set(relPath, Date.now());
}
function isRecentSelfWrite(relPath) {
  const ts = selfWriteTimestamps.get(relPath);
  if (!ts) return false;
  if (Date.now() - ts < 1500) return true;
  selfWriteTimestamps.delete(relPath);
  return false;
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 },
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcast(payload) {
  const msg = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(msg);
    }
  }
}

wss.on('connection', (ws) => {
  ws.send(
    JSON.stringify({
      type: 'connected',
      workspaceDir: WORKSPACE_DIR,
    })
  );
});

// Watch workspace directory for AI agent or external editor edits
const watcher = chokidar.watch(WORKSPACE_DIR, {
  ignoreInitial: true,
  ignored: (p) => {
    const rel = path.relative(WORKSPACE_DIR, p).replace(/\\/g, '/');
    return rel.startsWith('.build') || rel.split('/').some((seg) => seg.startsWith('.'));
  },
  awaitWriteFinish: {
    stabilityThreshold: 200,
    pollInterval: 80,
  },
});

watcher.on('all', (event, filePath) => {
  const rel = path.relative(WORKSPACE_DIR, filePath).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..') || rel.startsWith('.build')) return;
  if (event === 'change' && isRecentSelfWrite(rel)) return;
  if (event === 'add' && isRecentSelfWrite(rel)) return;

  broadcast({
    type: 'fs-event',
    event,
    path: rel,
    external: true,
    timestamp: Date.now(),
  });
});

// API: Workspace info & available compilers
app.get('/api/status', async (_req, res) => {
  try {
    const compilers = await detectCompilers();
    const defaultMain = findDefaultMainFile();
    res.json({
      workspaceDir: WORKSPACE_DIR,
      defaultMain,
      compilers,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: List files
app.get('/api/files', (_req, res) => {
  try {
    res.json({
      workspaceDir: WORKSPACE_DIR,
      files: buildFileTree(WORKSPACE_DIR),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: Read file content
app.get('/api/file', (req, res) => {
  try {
    const { resolved, rel } = safeResolveWorkspace(req.query.path);
    if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      return res.status(404).json({ error: 'File not found' });
    }
    const ext = path.extname(resolved).toLowerCase();
    const stat = fs.statSync(resolved);
    if (TEXT_EXTENSIONS.has(ext) || ext === '') {
      const content = fs.readFileSync(resolved, 'utf8');
      res.json({
        path: rel,
        fullPath: resolved,
        isText: true,
        content,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      });
    } else {
      res.json({
        path: rel,
        fullPath: resolved,
        isText: false,
        content: null,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        rawUrl: `/api/file/raw?path=${encodeURIComponent(rel)}`,
      });
    }
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// API: Serve raw binary file (images, PDFs, etc.)
app.get('/api/file/raw', (req, res) => {
  try {
    const { resolved } = safeResolveWorkspace(req.query.path);
    if (!fs.existsSync(resolved)) return res.status(404).end();
    res.sendFile(resolved);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// API: Save/create text file
app.put('/api/file', (req, res) => {
  try {
    const { path: filePath, content } = req.body || {};
    const { resolved, rel } = safeResolveWorkspace(filePath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    markSelfWrite(rel);
    fs.writeFileSync(resolved, typeof content === 'string' ? content : '', 'utf8');
    const stat = fs.statSync(resolved);
    res.json({ ok: true, path: rel, fullPath: resolved, mtimeMs: stat.mtimeMs });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// API: Create folder
app.post('/api/folder', (req, res) => {
  try {
    const { resolved, rel } = safeResolveWorkspace(req.body?.path);
    fs.mkdirSync(resolved, { recursive: true });
    res.json({ ok: true, path: rel });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// API: Rename/move file or folder
app.post('/api/rename', (req, res) => {
  try {
    const from = safeResolveWorkspace(req.body?.oldPath);
    const to = safeResolveWorkspace(req.body?.newPath);
    if (!fs.existsSync(from.resolved)) {
      return res.status(404).json({ error: 'Source not found' });
    }
    fs.mkdirSync(path.dirname(to.resolved), { recursive: true });
    markSelfWrite(to.rel);
    fs.renameSync(from.resolved, to.resolved);
    res.json({ ok: true, oldPath: from.rel, newPath: to.rel });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// API: Delete file or folder
app.delete('/api/file', (req, res) => {
  try {
    const { resolved, rel } = safeResolveWorkspace(req.query.path);
    if (!rel) return res.status(400).json({ error: 'Cannot delete workspace root' });
    if (fs.existsSync(resolved)) {
      fs.rmSync(resolved, { recursive: true, force: true });
    }
    res.json({ ok: true, path: rel });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// API: Upload files or an Overleaf .zip project
app.post('/api/upload', upload.array('files'), (req, res) => {
  try {
    const targetSubdir = String(req.body?.folder || '').trim();
    const { resolved: targetDir } = safeResolveWorkspace(targetSubdir);
    fs.mkdirSync(targetDir, { recursive: true });

    const uploaded = [];
    for (const file of req.files || []) {
      const ext = path.extname(file.originalname).toLowerCase();
      if (ext === '.zip') {
        const extracted = extractZipSafely(file.buffer, targetDir);
        extracted.forEach((rel) => markSelfWrite(path.posix.join(targetSubdir, rel)));
        uploaded.push(...extracted);
      } else {
        const safeName = path.basename(file.originalname);
        const dest = path.join(targetDir, safeName);
        const rel = path.relative(WORKSPACE_DIR, dest).replace(/\\/g, '/');
        markSelfWrite(rel);
        fs.writeFileSync(dest, file.buffer);
        uploaded.push(rel);
      }
    }

    broadcast({ type: 'fs-event', event: 'upload', path: uploaded[0] || '', external: false });
    res.json({ ok: true, uploaded });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Keep track of latest compiled PDF per mainFile
let lastPdfInfo = null;

// API: Compile LaTeX project
app.post('/api/compile', async (req, res) => {
  try {
    const mainFile = req.body?.mainFile || findDefaultMainFile();
    const engine = req.body?.engine || 'auto';
    if (!mainFile) {
      return res.status(400).json({ error: 'No .tex file found in workspace' });
    }

    const result = await compileProject({
      projectDir: WORKSPACE_DIR,
      mainFile,
      engine,
    });

    if (result.ok && result.pdfPath) {
      lastPdfInfo = {
        path: result.pdfPath,
        mainFile,
        engine: result.engine,
        updatedAt: Date.now(),
      };
    }

    res.json({
      ok: result.ok,
      engine: result.engine,
      durationMs: result.durationMs,
      mainFile,
      pdfUrl: result.ok ? `/api/pdf?t=${Date.now()}` : null,
      log: result.log,
      diagnostics: result.diagnostics,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err.message,
      log: err.message,
      diagnostics: [{ severity: 'error', line: null, message: err.message }],
    });
  }
});

// API: Serve latest compiled PDF
app.get('/api/pdf', (req, res) => {
  if (!lastPdfInfo?.path || !fs.existsSync(lastPdfInfo.path)) {
    // Attempt to locate any built pdf
    const buildDir = path.join(WORKSPACE_DIR, '.build');
    if (fs.existsSync(buildDir)) {
      const pdf = fs.readdirSync(buildDir).find((f) => f.toLowerCase().endsWith('.pdf'));
      if (pdf) {
        const full = path.join(buildDir, pdf);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Cache-Control', 'no-store');
        return res.sendFile(full);
      }
    }
    return res.status(404).json({ error: 'No compiled PDF yet' });
  }
  const download = req.query.download === '1';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'no-store');
  if (download) {
    const outName = path.basename(lastPdfInfo.mainFile, '.tex') + '.pdf';
    res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
  }
  res.sendFile(lastPdfInfo.path);
});

// Serve production frontend build if present
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

server.listen(PORT, () => {
  console.log(`\n  TexForge LaTeX Resume Editor server running at http://localhost:${PORT}`);
  console.log(`  Workspace folder (point your AI agent here): ${WORKSPACE_DIR}\n`);
});
