# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development
npm run dev          # Web app at http://localhost:3007
npm run cli -- <args>  # Run CLI from source (e.g. npm run cli -- inspect file.elpx)

# Type checking
npm run check:web    # Check app/ + src/ (tsconfig.json)
npm run check:cli    # Check cli/ + src/ (tsconfig.cli.json)
npm run check        # Both

# Build
npm run build        # Web → docs/ (GitHub Pages)
npm run build:cli    # CLI → dist/cli/
npm run build:all    # Both

# Preview built web app
npm run preview
```

## Architecture decisions (ADR)

Technical decisions that constrain future work are recorded in `adr/`: one numbered file per decision, with context, decision, discarded alternatives and consequences. They are written in Spanish, like the README and the CHANGELOG.

Write one when the decision constrains what comes next, when a reasonable alternative was discarded for a reason the code does not show, or when someone could undo it in good faith believing it an improvement. An ordinary change does not need one.

Read the relevant ADR before changing anything it explains. If the change is still worth making, add a new ADR and mark the previous one as superseded — ADRs are not rewritten.

## Architecture

The project exposes a **shared conversion core** (`src/`) through two separate frontends:

- **`app/`** — Web app entry point (Vite root). `app/main.ts` is the UI layer; `src/main.ts` is the web interface logic.
- **`cli/execonvert.ts`** — CLI entry point. Parses args, calls converters from `src/`, writes output files.
- **`cli/runtime.ts`** — Node-specific polyfills and setup (`installCliRuntime()` must be called before any conversion in CLI context).
- **`bin/execonvert.js`** — Shell launcher; the `execonvert` command users install.
- **`src/`** — All format conversion logic, shared by both frontends.

### Core conversion modules (`src/`)

| File | Responsibility |
|---|---|
| `converter.ts` | Parse `.elpx`, page selection, HTML normalization, export to `.docx` and `.pdf`. PDF in Node uses Puppeteer + MathJax SVG; `pdfmake` is the browser fallback. |
| `legacy-elp.ts` | Convert `.elp` (legacy) to `.elpx` using bundled eXeLearning importers/exporters. |
| `activities.ts` | Interactive iDevices as exercises on paper, with eXeLearning's own `WorksheetExporter` (ADR 0016). |
| `exe-bundles.ts` | Loads the vendored eXeLearning scripts, in the browser and in Node. |
| `docx-import.ts` | Import `.docx` → `.elpx`. |
| `odt-import.ts`, `odt-export.ts` | `.odt` in and out (ADR 0013). |
| `starmath.ts`, `mathml-latex.ts` | Formulas of an `.odt`: MathML → StarMath (what LibreOffice reads) and MathML → LaTeX. |
| `elpx-markdown.ts` | Export `.elpx` → `.md`, without images, with them embedded, or in a `.zip` with them in `img/`. |
| `markdown-import.ts` | Import `.md`/`.txt`/`.zip` (one Markdown document + images) → `.elpx`. |
| `html-import.ts` | Import `.html`/`.htm`/`.zip` (web page + images, or a whole site such as a Google Takeout export, ADR 0003) → `.elpx`. |
| `latex-import.ts` | Import `.tex`/`.zip` (LaTeX project) → `.elpx` via the unified-latex AST; formulas are copied verbatim from the source. Lazy-loaded in the web app. |
| `lyx-import.ts` | Turns a `.lyx` document into the LaTeX that `latex-import.ts` reads (ADR 0010). |
| `import-files.ts` | Shared by importers: `.zip` detection by contents, relative paths, image embedding. |
| `pdf-import.ts` | Web only: opens EdiMarkdown's PDF dialog (copied verbatim into `app/public/pdf/` by `npm run sync:pdf`, never edited by hand). Excluded from the CLI build (ADR 0007). |
| `pdf-markdown.ts` | Shared by web and CLI: the converter's Markdown → `.elpx`, notes at the end of their section. The CLI runs the same converter in Node in `cli/pdf-node.ts` (ADR 0008). |
| `file-needs.ts` | Web only: what a file lacks to be converted whole, told on opening it (ADR 0014). |
| `format-help.ts` | Web only: the «Qué necesita cada formato» help (es/ca/en). Update it whenever a format gains or loses a requirement. |
| `import-images.ts` | Shared final step: moves the imported data: images to `content/resources` and reduces those over 1920 px with the jSquash WebAssembly codecs (ADR 0002). |
| `i18n.ts` | Shared i18n (es/ca/en). CLI adds its own message layer on top in `execonvert.ts`. |

### Conversion matrix

```
in:  .elp .elpx .docx .odt .md .html .tex .lyx .pdf .zip
out: .elpx .docx .odt .md .pdf .zip (= .md + images)   (any in → any out but its own format, always through an .elpx, ADR 0012)
.zip  → by contents: content.xml = .elpx, contentv3.xml = .elp, any .tex = LaTeX project, any .lyx = LyX project, any .html = web page, else .md document
```

### Conversion decisions

- **Empty pages are kept on `.docx` import.** A heading with no text below it produces a page with an empty text iDevice. This is deliberate: some people write only the outline in Word, import it and fill in the content in eXeLearning. Do not clean up those components.
- **The `.elpx → .docx → .elpx` round trip is a diagnostic, not a use case.** People convert in one direction only. Before prioritising a difference found in a round trip, check that it also shows up in a one-way conversion.

- **Titles made up by the importer** («Página 1», «Contenido», the file name) stay in the `.elpx` and out of a direct conversion: the importer reports them in `InventedTitles`.
- **Hidden content stays out** of every document unless `includeHidden` is set (ADR 0017). A page with something left out never uses the HTML page eXeLearning exported, which carries it.
- **linkedom, the CLI's DOM, is not a browser**: it splits text at every entity, and its elements are not instances of the specific classes (`HTMLTableRowElement`). Compare tag names, and join adjacent text nodes before looking for formulas. It gives no `parsererror` either: broken XML is found with xmldom.

### Static web pages

The info pages (`info/index.html`, `info/cli.html`, etc.) live in `app/public/info/`. Vite copies `app/public/` to `docs/` during build — **never edit `docs/info/` directly**, those files are overwritten on every build.

### Build outputs

- Web build → `docs/` (served as GitHub Pages at execonvert.github.io)
- CLI build → `dist/cli/` (bundled for npm publish and native packaging)
- Native packages (`.deb`, `AppImage`, `.exe`, `.pkg`) are built via GitHub Actions using scripts in `scripts/package-cli/`

### TypeScript setup

Two separate `tsconfig` files cover different environments:
- `tsconfig.json` → web (includes `vite/client` types, covers `app/` and `src/`)
- `tsconfig.cli.json` → CLI (includes `node` types, covers `cli/` and `src/`)
- `tsconfig.base.json` → shared base (ES2022, strict, noEmit, Bundler resolution)

The `src/` modules are intentionally written to work in both browser and Node environments. Avoid adding Node-only APIs to `src/`; put them in `cli/runtime.ts` instead.
