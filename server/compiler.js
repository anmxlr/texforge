import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';

const execFileAsync = promisify(execFile);

const CANDIDATE_COMPILERS = ['tectonic', 'pdflatex', 'xelatex', 'lualatex'];

/**
 * Detect which local LaTeX compilers are available on PATH.
 */
export async function detectCompilers() {
  const found = [];
  const isWin = process.platform === 'win32';
  const lookupCmd = isWin ? 'where' : 'which';

  for (const name of CANDIDATE_COMPILERS) {
    try {
      const { stdout } = await execFileAsync(lookupCmd, [name], { timeout: 3000 });
      const binPath = stdout.split(/\r?\n/).find(Boolean)?.trim();
      if (binPath) {
        found.push({ id: name, label: name, path: binPath, type: 'local' });
      }
    } catch {
      // Not installed
    }
  }

  // Always offer the remote texlive.net compiler (zero-install fallback)
  found.push({
    id: 'texlive-remote',
    label: 'TeX Live Cloud (texlive.net)',
    path: 'https://texlive.net/cgi-bin/latexcgi',
    type: 'remote',
  });

  return found;
}

/**
 * Parse LaTeX compilation logs into structured errors/warnings with line numbers.
 */
export function parseLatexLog(logText) {
  const diagnostics = [];
  if (!logText) return diagnostics;

  const lines = logText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Standard TeX error: "! Undefined control sequence."
    if (line.startsWith('! ')) {
      const message = line.slice(2).trim();
      let lineNum = null;
      let context = '';
      for (let j = i + 1; j < Math.min(i + 8, lines.length); j++) {
        const next = lines[j];
        const m = next.match(/^l\.(\d+)\s*(.*)/);
        if (m) {
          lineNum = Number.parseInt(m[1], 10);
          context = m[2].trim();
          break;
        }
      }
      diagnostics.push({
        severity: 'error',
        line: lineNum,
        message: context ? `${message} (${context})` : message,
      });
      continue;
    }

    // Tectonic / file-line-error style: "resume.tex:42: Undefined control sequence"
    const flMatch = line.match(/^([^:\r\n]+\.(?:tex|cls|sty|bib)):(\d+):\s*(.+)$/i);
    if (flMatch) {
      diagnostics.push({
        severity: flMatch[3].toLowerCase().includes('warning') ? 'warning' : 'error',
        file: path.basename(flMatch[1]),
        line: Number.parseInt(flMatch[2], 10),
        message: flMatch[3].trim(),
      });
      continue;
    }

    // LaTeX / Package Warning
    const warnMatch = line.match(/^(LaTeX|Package\s+\S+|Class\s+\S+)\s+Warning:\s*(.+)/);
    if (warnMatch) {
      const lineMatch = line.match(/input line (\d+)/i);
      diagnostics.push({
        severity: 'warning',
        line: lineMatch ? Number.parseInt(lineMatch[1], 10) : null,
        message: `${warnMatch[1]}: ${warnMatch[2].trim()}`,
      });
    }
  }

  return diagnostics;
}

/**
 * Check if a project directory contains only a single main .tex file or multiple files.
 */
function listProjectFilesRecursive(dir, baseDir = dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === '.build') continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      results.push(...listProjectFilesRecursive(full, baseDir));
    } else {
      // Skip generated build artifacts
      if (/\.(aux|log|out|fls|fdb_latexmk|synctex\.gz|toc|nav|snm|bbl|blg)$/i.test(entry.name)) {
        continue;
      }
      results.push({ rel, full });
    }
  }
  return results;
}

/**
 * Compile using a local compiler (tectonic, pdflatex, xelatex, lualatex).
 */
async function compileLocal(projectDir, mainFile, engine, buildDir) {
  fs.mkdirSync(buildDir, { recursive: true });
  const mainFull = path.join(projectDir, mainFile);
  if (!fs.existsSync(mainFull)) {
    throw new Error(`Main file not found: ${mainFile}`);
  }

  const baseName = path.basename(mainFile, path.extname(mainFile));
  const pdfPath = path.join(buildDir, `${baseName}.pdf`);
  const start = Date.now();

  let args = [];
  if (engine === 'tectonic') {
    args = ['-X', 'compile', mainFull, '--outdir', buildDir, '--keep-logs'];
  } else {
    args = [
      '-interaction=nonstopmode',
      '-halt-on-error',
      '-file-line-error',
      `-output-directory=${buildDir}`,
      mainFull,
    ];
  }

  let log = '';
  let ok = false;

  try {
    const res = await execFileAsync(engine, args, {
      cwd: projectDir,
      timeout: 60000,
      maxBuffer: 10 * 1024 * 1024,
    });
    log = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
    ok = fs.existsSync(pdfPath);
  } catch (err) {
    log = `${err.stdout || ''}\n${err.stderr || ''}\n${err.message || ''}`.trim();
    ok = false;
  }

  // Fallback to reading .log file for fuller TeX diagnostics
  const logFilePath = path.join(buildDir, `${baseName}.log`);
  if (fs.existsSync(logFilePath)) {
    const fileLog = fs.readFileSync(logFilePath, 'utf8');
    if (fileLog.length > log.length) {
      log = fileLog;
    }
  }

  // For pdflatex/xelatex/lualatex, run a second pass when successful to resolve refs/links
  if (ok && engine !== 'tectonic') {
    try {
      await execFileAsync(engine, args, {
        cwd: projectDir,
        timeout: 60000,
        maxBuffer: 10 * 1024 * 1024,
      });
    } catch {
      // Keep first pass PDF
    }
  }

  return {
    ok,
    engine,
    durationMs: Date.now() - start,
    pdfPath: ok ? pdfPath : null,
    log,
    diagnostics: parseLatexLog(log),
  };
}

/**
 * Compile using TeX Live Cloud (https://texlive.net/cgi-bin/latexcgi).
 * Supports multi-file projects (custom .cls, .sty, images, .bib) via multipart upload.
 */
async function compileRemoteTexLive(projectDir, mainFile, buildDir) {
  fs.mkdirSync(buildDir, { recursive: true });
  const start = Date.now();
  const baseName = path.basename(mainFile, path.extname(mainFile));
  const pdfPath = path.join(buildDir, `${baseName}.pdf`);

  const files = listProjectFilesRecursive(projectDir);
  const mainEntry = files.find((f) => f.rel === mainFile.replace(/\\/g, '/'));
  if (!mainEntry) {
    throw new Error(`Main file not found: ${mainFile}`);
  }

  const form = new FormData();
  const mainContent = fs.readFileSync(mainEntry.full);
  form.append('filecontents[]', new Blob([mainContent], { type: 'text/plain' }), mainEntry.rel);
  form.append('filename[]', 'document.tex');

  // Attach supporting files (.cls, .sty, .bib, images, other .tex files)
  for (const f of files) {
    if (f.rel === mainEntry.rel) continue;
    if (f.rel.toLowerCase().endsWith('.pdf') && f.rel === 'output.pdf') continue;
    const buf = fs.readFileSync(f.full);
    form.append('filecontents[]', new Blob([buf]), f.rel);
    form.append('filename[]', f.rel);
  }

  form.append('engine', 'pdflatex');
  form.append('return', 'pdf');

  let res;
  try {
    res = await fetch('https://texlive.net/cgi-bin/latexcgi', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    const msg = `Remote compile failed to reach texlive.net: ${err.message}. Install Tectonic or MiKTeX locally for offline compilation.`;
    return {
      ok: false,
      engine: 'texlive-remote',
      durationMs: Date.now() - start,
      pdfPath: null,
      log: msg,
      diagnostics: [{ severity: 'error', line: null, message: msg }],
    };
  }

  const contentType = res.headers.get('content-type') || '';
  const arrayBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuf);

  // If texlive.net returns a PDF directly
  if (contentType.includes('application/pdf') || buf.subarray(0, 5).toString() === '%PDF-') {
    fs.writeFileSync(pdfPath, buf);
    return {
      ok: true,
      engine: 'texlive-remote',
      durationMs: Date.now() - start,
      pdfPath,
      log: `Compiled successfully via TeX Live Cloud (texlive.net) in ${Date.now() - start} ms (${(buf.length / 1024).toFixed(1)} KB).`,
      diagnostics: [],
    };
  }

  // Otherwise texlive.net returned the error log text
  const log = buf.toString('utf8');
  return {
    ok: false,
    engine: 'texlive-remote',
    durationMs: Date.now() - start,
    pdfPath: null,
    log: log || `Remote compiler returned HTTP ${res.status} (${contentType})`,
    diagnostics: parseLatexLog(log),
  };
}

/**
 * Unified compile entrypoint.
 */
export async function compileProject({ projectDir, mainFile, engine = 'auto' }) {
  const buildDir = path.join(projectDir, '.build');
  const available = await detectCompilers();

  let selectedEngine = engine;
  if (engine === 'auto') {
    const firstLocal = available.find((c) => c.type === 'local');
    selectedEngine = firstLocal ? firstLocal.id : 'texlive-remote';
  }

  if (selectedEngine === 'texlive-remote') {
    return compileRemoteTexLive(projectDir, mainFile, buildDir);
  }

  const isInstalled = available.some((c) => c.id === selectedEngine && c.type === 'local');
  if (!isInstalled) {
    throw new Error(
      `Compiler "${selectedEngine}" is not installed on PATH. Choose "Auto" or "TeX Live Cloud", or install Tectonic/MiKTeX.`
    );
  }

  return compileLocal(projectDir, mainFile, selectedEngine, buildDir);
}

/**
 * Extract an uploaded Overleaf .zip archive safely into projectDir.
 */
export function extractZipSafely(zipBuffer, targetDir) {
  const zip = new AdmZip(zipBuffer);
  const entries = zip.getEntries();
  const extracted = [];

  for (const entry of entries) {
    if (entry.isDirectory) continue;
    const rawName = entry.entryName.replace(/\\/g, '/');
    const normalized = path.posix.normalize(rawName).replace(/^(\.\.\/)+/, '');
    if (!normalized || normalized.startsWith('/') || normalized.includes('__MACOSX')) continue;

    const dest = path.resolve(targetDir, normalized);
    if (!dest.startsWith(path.resolve(targetDir))) continue;

    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, entry.getData());
    extracted.push(normalized);
  }

  return extracted;
}
