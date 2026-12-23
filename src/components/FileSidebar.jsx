import React, { useState } from 'react';
import {
  FileText,
  FileCode,
  Image as ImageIcon,
  Folder,
  FolderOpen,
  FilePlus,
  FolderPlus,
  Upload,
  Trash2,
  Star,
  Copy,
  Check,
  Edit3,
} from 'lucide-react';

function getFileIcon(node) {
  const ext = node.ext?.toLowerCase() || '';
  if (ext === '.tex') return <FileText className="w-4 h-4 text-emerald-400 shrink-0" />;
  if (['.cls', '.sty', '.bib', '.bst'].includes(ext))
    return <FileCode className="w-4 h-4 text-sky-400 shrink-0" />;
  if (['.png', '.jpg', '.jpeg', '.svg', '.webp', '.pdf'].includes(ext))
    return <ImageIcon className="w-4 h-4 text-amber-400 shrink-0" />;
  return <FileText className="w-4 h-4 text-zinc-400 shrink-0" />;
}

function TreeNode({
  node,
  depth,
  activeFile,
  mainFile,
  onSelect,
  onSetMain,
  onDelete,
  onRename,
}) {
  const [expanded, setExpanded] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(node.name);

  const commitRename = () => {
    const trimmed = draftName.trim();
    setRenaming(false);
    if (!trimmed || trimmed === node.name) {
      setDraftName(node.name);
      return;
    }
    const parentDir = node.path.includes('/')
      ? node.path.slice(0, node.path.lastIndexOf('/'))
      : '';
    const newPath = parentDir ? `${parentDir}/${trimmed}` : trimmed;
    onRename(node.path, newPath);
  };

  if (node.type === 'folder') {
    return (
      <div>
        <div
          className="group flex items-center gap-1.5 px-2 py-1 rounded text-xs text-zinc-300 hover:bg-zinc-800/80 cursor-pointer"
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? (
            <FolderOpen className="w-4 h-4 text-zinc-400 shrink-0" />
          ) : (
            <Folder className="w-4 h-4 text-zinc-400 shrink-0" />
          )}
          <span className="truncate flex-1">{node.name}</span>
          <button
            title="Delete folder"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(node.path);
            }}
            className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-500 hover:text-red-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
        {expanded &&
          node.children?.map((child) => (
            <TreeNode
              key={child.path}
              node={child}
              depth={depth + 1}
              activeFile={activeFile}
              mainFile={mainFile}
              onSelect={onSelect}
              onSetMain={onSetMain}
              onDelete={onDelete}
              onRename={onRename}
            />
          ))}
      </div>
    );
  }

  const isActive = activeFile === node.path;
  const isMain = mainFile === node.path;
  const isTex = node.ext?.toLowerCase() === '.tex';

  return (
    <div
      className={`group flex items-center gap-1.5 px-2 py-1.5 rounded text-xs cursor-pointer transition-colors ${
        isActive
          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
          : 'text-zinc-300 hover:bg-zinc-800/70 border border-transparent'
      }`}
      style={{ paddingLeft: `${8 + depth * 12}px` }}
      onClick={() => onSelect(node.path)}
    >
      {getFileIcon(node)}
      {renaming ? (
        <input
          autoFocus
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          onBlur={commitRename}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename();
            if (e.key === 'Escape') {
              setDraftName(node.name);
              setRenaming(false);
            }
          }}
          className="flex-1 min-w-0 bg-zinc-900 text-zinc-100 px-1 py-0.5 rounded border border-emerald-500/50 outline-none text-xs"
        />
      ) : (
        <span className="truncate flex-1" title={node.path}>
          {node.name}
        </span>
      )}

      {isMain && !renaming && (
        <span
          title="Main compile target"
          className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-medium shrink-0"
        >
          main
        </span>
      )}

      {!renaming && (
        <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
          {isTex && !isMain && (
            <button
              title="Set as main file to compile"
              onClick={(e) => {
                e.stopPropagation();
                onSetMain(node.path);
              }}
              className="p-0.5 text-zinc-500 hover:text-emerald-400"
            >
              <Star className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            title="Rename"
            onClick={(e) => {
              e.stopPropagation();
              setDraftName(node.name);
              setRenaming(true);
            }}
            className="p-0.5 text-zinc-500 hover:text-zinc-200"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            title="Delete"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(node.path);
            }}
            className="p-0.5 text-zinc-500 hover:text-red-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function FileSidebar({
  files,
  workspaceDir,
  activeFile,
  mainFile,
  onSelect,
  onSetMain,
  onCreateFile,
  onCreateFolder,
  onUploadClick,
  onDelete,
  onRename,
}) {
  const [copied, setCopied] = useState(false);

  const copyPath = async () => {
    const target = activeFile ? `${workspaceDir}\\${activeFile.replace(/\//g, '\\')}` : workspaceDir;
    await navigator.clipboard.writeText(target);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <aside className="h-full flex flex-col bg-zinc-900/90 border-r border-zinc-800 select-none">
      <div className="px-3 py-2.5 border-b border-zinc-800 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Project Files
        </span>
        <div className="flex items-center gap-1">
          <button
            title="New file"
            onClick={onCreateFile}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            title="New folder"
            onClick={onCreateFolder}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            title="Upload .tex, .cls, images, or Overleaf .zip"
            onClick={onUploadClick}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {files.length === 0 ? (
          <div className="text-center py-8 px-3">
            <p className="text-xs text-zinc-500 mb-3">No files yet.</p>
            <button
              onClick={onUploadClick}
              className="text-xs px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
            >
              Upload Resume (.tex / .zip)
            </button>
          </div>
        ) : (
          files.map((node) => (
            <TreeNode
              key={node.path}
              node={node}
              depth={0}
              activeFile={activeFile}
              mainFile={mainFile}
              onSelect={onSelect}
              onSetMain={onSetMain}
              onDelete={onDelete}
              onRename={onRename}
            />
          ))
        )}
      </div>

      {/* Copy path footer */}
      <div className="p-2 border-t border-zinc-800">
        <button
          onClick={copyPath}
          title="Copy absolute path of the active file"
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-medium bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 border border-zinc-700/80 transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Copy path
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
