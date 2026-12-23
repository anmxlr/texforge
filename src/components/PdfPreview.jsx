import React, { useState } from 'react';
import {
  Download,
  ExternalLink,
  RefreshCw,
  FileWarning,
  FileText,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export default function PdfPreview({ pdfUrl, compiling, lastError, onCompile, durationMs, engine }) {
  const [zoom, setZoom] = useState(100);

  return (
    <div className="h-full flex flex-col bg-zinc-900/60">
      {/* Preview Toolbar */}
      <div className="h-9 px-3 border-b border-zinc-800 bg-zinc-900/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            PDF Preview
          </span>
          {durationMs != null && !compiling && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 truncate">
              {engine === 'texlive-remote' ? 'TeX Live Cloud' : engine} · {(durationMs / 1000).toFixed(2)}s
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            title="Zoom out"
            onClick={() => setZoom((z) => Math.max(50, z - 15))}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] text-zinc-400 w-9 text-center font-mono">{zoom}%</span>
          <button
            title="Zoom in"
            onClick={() => setZoom((z) => Math.min(200, z + 15))}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-zinc-800 mx-1" />

          <button
            title="Recompile PDF"
            onClick={onCompile}
            disabled={compiling}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${compiling ? 'animate-spin' : ''}`} />
          </button>

          {pdfUrl && (
            <>
              <a
                href={pdfUrl}
                target="_blank"
                rel="noreferrer"
                title="Open PDF in new tab"
                className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="/api/pdf?download=1"
                title="Download PDF"
                className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 ml-1"
              >
                <Download className="w-3 h-3" />
                PDF
              </a>
            </>
          )}
        </div>
      </div>

      {/* Preview Body */}
      <div className="flex-1 relative bg-zinc-950 overflow-auto flex items-center justify-center">
        {pdfUrl ? (
          <iframe
            key={pdfUrl}
            src={`${pdfUrl}#toolbar=0&navpanes=0&zoom=${zoom}`}
            title="Compiled Resume PDF"
            className="w-full h-full border-0 bg-white"
          />
        ) : lastError ? (
          <div className="max-w-md text-center px-6 py-8">
            <FileWarning className="w-10 h-10 text-red-400 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-zinc-200 mb-1">Compilation Failed</h3>
            <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
              Check the Errors &amp; Log panel below for exact line numbers and details.
            </p>
            <button
              onClick={onCompile}
              className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
            >
              Retry Compile
            </button>
          </div>
        ) : (
          <div className="max-w-sm text-center px-6 py-8">
            <FileText className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
            <h3 className="text-sm font-medium text-zinc-300 mb-1">Ready to Compile</h3>
            <p className="text-xs text-zinc-500 mb-4">
              Click <span className="text-zinc-300 font-medium">Compile</span> (or press{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px]">Ctrl+S</kbd>)
              to generate your PDF preview.
            </p>
            <button
              onClick={onCompile}
              disabled={compiling}
              className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50"
            >
              {compiling ? 'Compiling…' : 'Compile Now'}
            </button>
          </div>
        )}

        {compiling && (
          <div className="absolute inset-0 bg-zinc-950/60 backdrop-blur-[1px] flex items-center justify-center z-10">
            <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-zinc-900 border border-zinc-700 shadow-xl">
              <RefreshCw className="w-4 h-4 text-emerald-400 animate-spin" />
              <span className="text-xs font-medium text-zinc-200">Compiling LaTeX…</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
