import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, Terminal, ChevronDown, ChevronUp } from 'lucide-react';

export default function LogPanel({ log, diagnostics, open, onToggle, onJumpToLine }) {
  const [tab, setTab] = useState('issues'); // 'issues' | 'raw'
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity === 'warning');

  return (
    <div className="border-t border-zinc-800 bg-zinc-950 flex flex-col shrink-0">
      {/* Header Bar */}
      <div
        className="h-8 px-3 flex items-center justify-between bg-zinc-900/90 cursor-pointer select-none hover:bg-zinc-900"
        onClick={onToggle}
      >
        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-zinc-300">
            <Terminal className="w-3.5 h-3.5 text-zinc-400" />
            Logs &amp; Issues
          </span>
          {errors.length > 0 && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 text-[11px] font-medium">
              <AlertCircle className="w-3 h-3" />
              {errors.length} {errors.length === 1 ? 'error' : 'errors'}
            </span>
          )}
          {warnings.length > 0 && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[11px] font-medium">
              <AlertTriangle className="w-3 h-3" />
              {warnings.length} {warnings.length === 1 ? 'warning' : 'warnings'}
            </span>
          )}
          {errors.length === 0 && warnings.length === 0 && log && (
            <span className="text-[11px] text-emerald-400">No issues</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {open && (
            <div className="flex items-center gap-1 mr-2" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => setTab('issues')}
                className={`px-2 py-0.5 rounded text-[11px] ${
                  tab === 'issues'
                    ? 'bg-zinc-700 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Issues ({diagnostics.length})
              </button>
              <button
                onClick={() => setTab('raw')}
                className={`px-2 py-0.5 rounded text-[11px] ${
                  tab === 'raw'
                    ? 'bg-zinc-700 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Raw Log
              </button>
            </div>
          )}
          {open ? (
            <ChevronDown className="w-4 h-4 text-zinc-400" />
          ) : (
            <ChevronUp className="w-4 h-4 text-zinc-400" />
          )}
        </div>
      </div>

      {/* Body */}
      {open && (
        <div className="h-44 overflow-auto p-2 border-t border-zinc-800/70 font-mono text-xs">
          {tab === 'issues' ? (
            diagnostics.length === 0 ? (
              <div className="text-zinc-500 p-2 text-xs font-sans">
                {log ? 'Compiled cleanly with no parsed errors or warnings.' : 'No logs yet.'}
              </div>
            ) : (
              <div className="space-y-1">
                {diagnostics.map((d, idx) => (
                  <button
                    key={idx}
                    onClick={() => d.line && onJumpToLine(d.line)}
                    className={`w-full text-left flex items-start gap-2 px-2.5 py-1.5 rounded hover:bg-zinc-900 transition-colors ${
                      d.line ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    {d.severity === 'error' ? (
                      <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <span
                        className={
                          d.severity === 'error' ? 'text-red-300' : 'text-amber-300'
                        }
                      >
                        {d.message}
                      </span>
                    </div>
                    {d.line && (
                      <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                        Line {d.line}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )
          ) : (
            <pre className="whitespace-pre-wrap text-[11px] text-zinc-300 leading-relaxed p-1">
              {log || 'No log output yet.'}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
