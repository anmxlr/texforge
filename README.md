# TexForge

Local LaTeX resume editor with live reload and PDF preview.

Files live in `workspace/`. Your IDE's AI agent (Cursor, Claude Code, Antigravity, Copilot, etc.) can edit `workspace/resume.tex` directly while you view changes and the compiled PDF at `http://localhost:3141`.

## Setup

```bash
npm install
cp workspace/resume.example.tex workspace/resume.tex
npm run build
npm start
```

Open `http://localhost:3141`.

For development with hot reload:

```bash
npm run dev
```

## Importing an existing resume

Drop `.tex`, `.cls`, `.sty`, `.bib`, image files, or an Overleaf `.zip` export onto the window, or click **Import**. You can also place files directly in `workspace/`.

## How AI editing works

1. Open `http://localhost:3141`.
2. Ask the AI agent in your IDE to edit `workspace/resume.tex` (for example, tailoring bullets for a job description or adjusting spacing to fit one page).
3. TexForge watches `workspace/` over WebSocket, reloads the file if there are no unsaved editor changes, and recompiles when **Auto-compile** is enabled.

Use **Copy path** in the sidebar to grab the absolute path of the active file. To keep multiple resume versions, store multiple `.tex` files in `workspace/` and click the star icon next to the one you want to compile.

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

`.gitignore` excludes everything in `workspace/` except `.gitkeep` and `resume.example.tex`, so personal `.tex` files, assets, and compiled `.pdf` outputs are not committed.

## License

[MIT](./LICENSE)
