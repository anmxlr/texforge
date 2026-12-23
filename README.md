# TexForge

Local LaTeX editor with live reload and PDF preview. Works for papers, reports, resumes, CVs, Beamer slides, and multi-file projects.

Files live in `workspace/`. Your IDE's AI agent (Cursor, Claude Code, Antigravity, Copilot, etc.) can edit any `.tex`, `.bib`, `.cls`, or `.sty` file directly while you view changes and the compiled PDF at `http://localhost:3141`.

## Setup

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3141`.

A starter example is included at `workspace/resume.example.tex` — copy it or drop in your own project:

```bash
cp workspace/resume.example.tex workspace/resume.tex
```

For development with hot reload:

```bash
npm run dev
```

## Importing an existing project

Drop `.tex`, `.cls`, `.sty`, `.bib`, image files, or an Overleaf `.zip` export onto the window, or click **Import**. You can also place files directly in `workspace/`.

## How AI editing works

1. Open `http://localhost:3141`.
2. Ask the AI agent in your IDE to edit files in `workspace/` (e.g., drafting sections, fixing LaTeX errors, formatting tables, adjusting spacing, or tailoring a document).
3. TexForge watches `workspace/` over WebSocket, reloads modified files if there are no unsaved editor changes, and recompiles when **Auto-compile** is enabled.

Use **Copy path** in the sidebar to grab the absolute path of the active file. To work with multiple root `.tex` documents in the same workspace, click the star icon next to the one you want to compile.

## Compilers

| Engine | Requirement | Notes |
| --- | --- | --- |
| TeX Live Cloud | Internet access | Default fallback via `https://texlive.net/cgi-bin/latexcgi`. Supports multi-file projects. |
| Tectonic | `tectonic` on `PATH` | Local offline builds; downloads packages on demand. |
| MiKTeX / TeX Live | `pdflatex`, `xelatex`, or `lualatex` on `PATH` | Local offline builds with two-pass compilation. |

With **Auto** selected, TexForge uses the first local compiler it finds and falls back to TeX Live Cloud.

## Shortcuts

- `Ctrl+S` / `Cmd+S` — Save and compile
- `Ctrl+Enter` / `Cmd+Enter` — Save and compile

## Privacy

`.gitignore` excludes everything in `workspace/` except `.gitkeep` and `resume.example.tex`, so personal documents, assets, and compiled `.pdf` outputs are not committed.

## License

[MIT](./LICENSE)
