import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play,
  Save,
  PanelLeftClose,
  PanelLeftOpen,
  Upload,
  WrapText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileUp,
} from 'lucide-react';
import LatexEditor from './components/LatexEditor.jsx';
import FileSidebar from './components/FileSidebar.jsx';
import PdfPreview from './components/PdfPreview.jsx';
import LogPanel from './components/LogPanel.jsx';

export default function App() {
  const [workspaceDir, setWorkspaceDir] = useState('');
  const [files, setFiles] = useState([]);
  const [compilers, setCompilers] = useState([]);
  const [engine, setEngine] = useState('auto');

  const [activeFile, setActiveFile] = useState(null);
  const [activeMeta, setActiveMeta] = useState({ isText: true, rawUrl: null });
  const [mainFile, setMainFile] = useState(null);
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');

  const [compiling, setCompiling] = useState(false);
  const [pdfUrl, setPdfUrl] = useState(null);
  const [compileLog, setCompileLog] = useState('');
  const [diagnostics, setDiagnostics] = useState([]);
  const [lastError, setLastError] = useState(false);
  const [durationMs, setDurationMs] = useState(null);
  const [usedEngine, setUsedEngine] = useState(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [logOpen, setLogOpen] = useState(false);
  const [wordWrap, setWordWrap] = useState(true);
  const [autoCompile, setAutoCompile] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  // Split pane width percentage for editor vs preview
  const [editorPct, setEditorPct] = useState(50);
  const containerRef = useRef(null);
  const editorRef = useRef(null);
  const fileInputRef = useRef(null);
  const toastTimerRef = useRef(null);

  // Refs for WebSocket handler freshness
  const activeFileRef = useRef(activeFile);
  const mainFileRef = useRef(mainFile);
  const dirtyRef = useRef(false);
  const autoCompileRef = useRef(autoCompile);
  const engineRef = useRef(engine);
  const compileTimerRef = useRef(null);

  const isDirty = content !== savedContent;
  activeFileRef.current = activeFile;
  mainFileRef.current = mainFile;
  dirtyRef.current = isDirty;
  autoCompileRef.current = autoCompile;
  engineRef.current = engine;

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const loadFiles = useCallback(async () => {
    const res = await fetch('/api/files');
    const data = await res.json();
    setWorkspaceDir(data.workspaceDir || '');
    setFiles(data.files || []);
    return data.files || [];
  }, []);

  const openFile = useCallback(async (filePath) => {
    const res = await fetch(`/api/file?path=${encodeURIComponent(filePath)}`);
    if (!res.ok) return;
    const data = await res.json();
    setActiveFile(data.path);
    setActiveMeta({ isText: data.isText, rawUrl: data.rawUrl || null });
    if (data.isText) {
      setContent(data.content ?? '');
      setSavedContent(data.content ?? '');
    } else {
      setContent('');
      setSavedContent('');
    }
  }, []);

  const runCompile = useCallback(
    async (targetMain = mainFileRef.current, targetEngine = engineRef.current) => {
      if (!targetMain) {
        showToast('No main .tex file selected.', 'error');
        return;
      }
      setCompiling(true);
      setLastError(false);
      try {
        const res = await fetch('/api/compile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mainFile: targetMain, engine: targetEngine }),
        });
        const data = await res.json();
        setCompileLog(data.log || '');
        setDiagnostics(data.diagnostics || []);
        setDurationMs(data.durationMs ?? null);
        setUsedEngine(data.engine || targetEngine);

        if (data.ok && data.pdfUrl) {
          setPdfUrl(data.pdfUrl);
          setLastError(false);
        } else {
          setLastError(true);
          setLogOpen(true);
          showToast('Compile failed — check Logs & Issues below.', 'error');
        }
      } catch (err) {
        setLastError(true);
        setLogOpen(true);
        setCompileLog(err.message);
        showToast(`Compile error: ${err.message}`, 'error');
      } finally {
        setCompiling(false);
      }
    },
    [showToast]
  );

  const saveActiveFile = useCallback(
    async (shouldCompile = true) => {
      if (!activeFile || !activeMeta.isText) return;
      const res = await fetch('/api/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: activeFile, content }),
      });
      if (res.ok) {
        setSavedContent(content);
        if (shouldCompile && mainFile) {
          await runCompile(mainFile, engine);
        } else {
          showToast(`Saved ${activeFile}`, 'success');
        }
      } else {
        showToast('Failed to save file.', 'error');
      }
    },
    [activeFile, activeMeta.isText, content, mainFile, engine, runCompile, showToast]
  );

  // Initial load
  useEffect(() => {
    (async () => {
      try {
        const statusRes = await fetch('/api/status');
        const status = await statusRes.json();
        setWorkspaceDir(status.workspaceDir || '');
        setCompilers(status.compilers || []);
        if (status.defaultMain) {
          setMainFile(status.defaultMain);
        }
        await loadFiles();
        if (status.defaultMain) {
          await openFile(status.defaultMain);
        }
      } catch (err) {
        showToast(`Backend unavailable: ${err.message}`, 'error');
      }
    })();
  }, [loadFiles, openFile, showToast]);

  // WebSocket live file watcher for AI agent edits
  useEffect(() => {
    let ws;
    let reconnectTimer;
    let closed = false;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);

      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) reconnectTimer = setTimeout(connect, 2000);
      };
      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type !== 'fs-event') return;
          await loadFiles();

          if (msg.external && msg.path === activeFileRef.current) {
            if (!dirtyRef.current) {
              await openFile(msg.path);
              showToast(`Reloaded ${msg.path}`, 'info');
            } else {
              showToast(`${msg.path} changed on disk (unsaved edits kept)`, 'warning');
            }
          }

          if (msg.external && autoCompileRef.current && mainFileRef.current) {
            clearTimeout(compileTimerRef.current);
            compileTimerRef.current = setTimeout(() => {
              runCompile(mainFileRef.current, engineRef.current);
            }, 500);
          }
        } catch {
          // ignore malformed messages
        }
      };
    };

    connect();
    return () => {
      closed = true;
      clearTimeout(reconnectTimer);
      clearTimeout(compileTimerRef.current);
      ws?.close();
    };
  }, [loadFiles, openFile, runCompile, showToast]);

  // File CRUD handlers
  const handleCreateFile = async () => {
    const name = window.prompt('New file name (e.g., sections/experience.tex):');
    if (!name?.trim()) return;
    const cleaned = name.trim();
    await fetch('/api/file', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: cleaned, content: '' }),
    });
    await loadFiles();
    await openFile(cleaned);
    if (!mainFile && cleaned.endsWith('.tex')) setMainFile(cleaned);
    showToast(`Created ${cleaned}`, 'success');
  };

  const handleCreateFolder = async () => {
    const name = window.prompt('New folder name (e.g., sections):');
    if (!name?.trim()) return;
    await fetch('/api/folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: name.trim() }),
    });
    await loadFiles();
  };

  const handleDelete = async (filePath) => {
    if (!window.confirm(`Delete "${filePath}"?`)) return;
    await fetch(`/api/file?path=${encodeURIComponent(filePath)}`, { method: 'DELETE' });
    await loadFiles();
    if (activeFile === filePath) {
      setActiveFile(null);
      setContent('');
      setSavedContent('');
    }
    if (mainFile === filePath) setMainFile(null);
    showToast(`Deleted ${filePath}`, 'info');
  };

  const handleRename = async (oldPath, newPath) => {
    await fetch('/api/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldPath, newPath }),
    });
    await loadFiles();
    if (activeFile === oldPath) setActiveFile(newPath);
    if (mainFile === oldPath) setMainFile(newPath);
  };

  const uploadFiles = async (fileList) => {
    if (!fileList?.length) return;
    const form = new FormData();
    for (const f of fileList) form.append('files', f);
    const res = await fetch('/api/upload', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Upload failed', 'error');
      return;
    }
    await loadFiles();
    const firstTex = data.uploaded?.find((p) => p.toLowerCase().endsWith('.tex'));
    if (firstTex) {
      setMainFile(firstTex);
      await openFile(firstTex);
      if (autoCompile) runCompile(firstTex, engine);
    }
    showToast(`Uploaded ${data.uploaded.length} file(s)`, 'success');
  };

  // Drag-resize divider between editor and PDF preview
  const startResize = (e) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();

    const onMove = (moveEvent) => {
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setEditorPct(Math.max(25, Math.min(75, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const hasLocalCompiler = compilers.some((c) => c.type === 'local');

  return (
    <div
      className="h-screen w-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        uploadFiles(e.dataTransfer.files);
      }}
    >
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".tex,.bib,.cls,.sty,.bst,.png,.jpg,.jpeg,.svg,.pdf,.zip,.txt"
        className="hidden"
        onChange={(e) => {
          uploadFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top bar */}
      <header className="h-12 px-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            title={sidebarOpen ? 'Hide files' : 'Show files'}
            onClick={() => setSidebarOpen((s) => !s)}
            className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>

          <span className="font-semibold text-sm tracking-tight text-zinc-100">TexForge</span>

          <div className="h-4 w-px bg-zinc-800 mx-1" />

          <div className="flex items-center gap-1.5 text-xs text-zinc-400 min-w-0">
            <span className="truncate max-w-[200px] text-zinc-300 font-mono text-[11px]">
              {activeFile || 'No file open'}
            </span>
            {isDirty && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" title="Unsaved changes" />
            )}
          </div>
        </div>

        {/* Center / Right Controls */}
        <div className="flex items-center gap-2">
          <span
            title={wsConnected ? 'Watching workspace/ for file changes' : 'Disconnected from server'}
            className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] px-2 py-1 text-zinc-400`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-zinc-600'}`}
            />
            {wsConnected ? 'Watching' : 'Offline'}
          </span>

          <label
            title="Recompile PDF automatically when files change on disk"
            className="hidden md:flex items-center gap-1.5 text-[11px] text-zinc-300 px-2 py-1 rounded hover:bg-zinc-800 cursor-pointer select-none"
          >
            <input
              type="checkbox"
              checked={autoCompile}
              onChange={(e) => setAutoCompile(e.target.checked)}
              className="accent-emerald-500"
            />
            Auto-compile
          </label>

          <select
            title="LaTeX compiler engine"
            value={engine}
            onChange={(e) => setEngine(e.target.value)}
            className="text-xs bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-zinc-200 outline-none focus:border-emerald-500"
          >
            <option value="auto">
              Auto ({hasLocalCompiler ? compilers[0].id : 'TeX Live Cloud'})
            </option>
            {compilers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <button
            title="Upload .tex, .cls, images, or Overleaf .zip"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Import</span>
          </button>

          <button
            title="Save file (Ctrl+S)"
            onClick={() => saveActiveFile(false)}
            disabled={!isDirty}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 disabled:opacity-40"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Save</span>
          </button>

          <button
            title="Save & Compile PDF (Ctrl+Enter)"
            onClick={() => (isDirty ? saveActiveFile(true) : runCompile(mainFile, engine))}
            disabled={compiling || !mainFile}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow disabled:opacity-50 transition-colors"
          >
            {compiling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            {compiling ? 'Compiling' : 'Compile'}
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0">
        {sidebarOpen && (
          <div className="w-60 shrink-0 min-h-0">
            <FileSidebar
              files={files}
              workspaceDir={workspaceDir}
              activeFile={activeFile}
              mainFile={mainFile}
              onSelect={openFile}
              onSetMain={(p) => {
                setMainFile(p);
                showToast(`Set ${p} as main compile file`, 'success');
              }}
              onCreateFile={handleCreateFile}
              onCreateFolder={handleCreateFolder}
              onUploadClick={() => fileInputRef.current?.click()}
              onDelete={handleDelete}
              onRename={handleRename}
            />
          </div>
        )}

        {/* Editor + Preview Container */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div ref={containerRef} className="flex-1 flex min-h-0 min-w-0">
            {/* Code Editor Pane */}
            <div
              className="flex flex-col min-w-0 min-h-0 bg-[#111214]"
              style={{ width: `${editorPct}%` }}
            >
              <div className="h-9 px-3 border-b border-zinc-800 bg-zinc-900/90 flex items-center justify-between shrink-0">
                <span className="text-[11px] font-mono text-zinc-400 truncate">
                  {activeFile || 'No file open'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    title="Toggle word wrap"
                    onClick={() => setWordWrap((w) => !w)}
                    className={`p-1 rounded text-xs ${
                      wordWrap
                        ? 'bg-zinc-700/80 text-zinc-100'
                        : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    <WrapText className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 relative">
                {activeFile ? (
                  activeMeta.isText ? (
                    <LatexEditor
                      ref={editorRef}
                      fileKey={activeFile}
                      value={content}
                      onChange={setContent}
                      onSave={() => saveActiveFile(true)}
                      onCompile={() => (isDirty ? saveActiveFile(true) : runCompile(mainFile, engine))}
                      wordWrap={wordWrap}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center p-6">
                      {activeMeta.rawUrl && (
                        <img
                          src={activeMeta.rawUrl}
                          alt={activeFile}
                          className="max-h-full max-w-full rounded border border-zinc-800"
                        />
                      )}
                    </div>
                  )
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-zinc-500 text-xs gap-2 p-6 text-center">
                    <p>Select a file from the left sidebar or import your existing LaTeX project.</p>
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                    >
                      Import .tex or Overleaf .zip
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Resizable Divider */}
            <div
              onMouseDown={startResize}
              className="w-1.5 bg-zinc-800 hover:bg-emerald-500/70 cursor-col-resize transition-colors shrink-0"
              title="Drag to resize panes"
            />

            {/* PDF Preview Pane */}
            <div className="flex-1 min-w-0 min-h-0">
              <PdfPreview
                pdfUrl={pdfUrl}
                compiling={compiling}
                lastError={lastError}
                onCompile={() => (isDirty ? saveActiveFile(true) : runCompile(mainFile, engine))}
                durationMs={durationMs}
                engine={usedEngine}
              />
            </div>
          </div>

          {/* Bottom Log & Error Drawer */}
          <LogPanel
            log={compileLog}
            diagnostics={diagnostics}
            open={logOpen}
            onToggle={() => setLogOpen((o) => !o)}
            onJumpToLine={(line) => {
              if (activeFile !== mainFile && mainFile) {
                openFile(mainFile).then(() => {
                  setTimeout(() => editorRef.current?.jumpToLine(line), 80);
                });
              } else {
                editorRef.current?.jumpToLine(line);
              }
            }}
          />
        </div>
      </div>

      {/* Drag-and-drop overlay */}
      {dragOver && (
        <div className="fixed inset-0 z-50 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center pointer-events-none">
          <div className="border-2 border-dashed border-emerald-400 rounded-xl px-12 py-10 text-center bg-zinc-900/90">
            <FileUp className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
            <p className="text-base font-semibold text-zinc-100">Drop your LaTeX files here</p>
            <p className="text-xs text-zinc-400 mt-1">
              Supports .tex, .cls, .sty, .bib, images, or full Overleaf .zip exports
            </p>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-12 right-5 z-40 flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium shadow-xl border ${
            toast.type === 'error'
              ? 'bg-red-950/95 border-red-700/60 text-red-200'
              : toast.type === 'warning'
              ? 'bg-amber-950/95 border-amber-700/60 text-amber-200'
              : toast.type === 'success'
              ? 'bg-emerald-950/95 border-emerald-700/60 text-emerald-200'
              : 'bg-zinc-900/95 border-zinc-700 text-zinc-100'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          )}
          {toast.message}
        </div>
      )}
    </div>
  );
}
