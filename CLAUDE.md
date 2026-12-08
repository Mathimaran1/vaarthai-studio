# Vaarthai Studio

Free, local video/caption editor for Tamil creators (pasted/uploaded captions with Tap to sync, storytelling reels, overlays). Runs fully offline; no speech recognition or LLM.
Stack: React + Vite + TypeScript, Zustand + zundo (undo), FastAPI, FFmpeg.
Preview = export: a shared canvas/WebGL renderer in `shared/` is used by the browser preview and the Node/FFmpeg export.

## Folder map
- `frontend/src/store/` Zustand stores: `projectStore.ts` (project + undo), `editorStore.ts` (UI state), `settingsStore.ts`
- `frontend/src/components/` panels and UI: `Timeline.tsx`, `Player.tsx`, `CompositorCanvas.tsx`, `PremiumCanvas.tsx`, `LeftPanel.tsx`, `PropertiesPanel.tsx`, `LayerProps.tsx`, `LayerRows.tsx`, `LayerHandles.tsx`, `BoxSelect.tsx`, `AppliedFx.tsx`, `CurvesEditor.tsx`, `FxThumb.tsx`, `StackOverlay.tsx`, `MediaPanel.tsx`, `LayoutsPanel.tsx`, `BehindPersonPanel.tsx`, `ExportDialog.tsx`, `TopBar.tsx`
- `frontend/src/lib/` helpers: `projectOps.ts`, `layerOps.ts`, `editorActions.ts`, `api.ts`, `db.ts` (IndexedDB), `presets.ts`, `premium.ts`
- `frontend/src/pages/` Home, Upload, Editor, Settings; `frontend/src/types.ts` project types
- `shared/` renderer used by preview AND export: `compositor.ts`, `layers.ts`, `fx.ts`, `captionRenderer.ts`, `premiumPresets.ts`, `textTemplates.ts`, `grade.ts` (temperature / curves / LUT), `filters.ts` (colour filters, Adjust), `pixelFx.ts`, `stack.ts`, `storyPreset.ts`, `beats.ts`
- `render/` Node export renderer (`compose.ts`, `overlay*.ts`) + snapshot test `snapshot.test.ts`
- `backend/main.py`, `models.py` (Pydantic, mirror of types.ts), `config.py`, `jobs.py`
- `backend/routers/` `export`, `fonts`, `media`, `storytelling`, `system`, `timing`
- `backend/services/` `ffmpeg_service`, `ass_builder`, `timeline`, `anim`, `media_store`, `fonts`, `system_fonts`, `storytelling_hints`, `caption_anim`, `speech_timing`, `word_align`, `google_transcribe`
- `backend/tests/` pytest (`test_*.py`); `scripts/` setup, run-backend, UI check scripts, sample makers
- `data/` uploads/exports/projects (never read); `assets/`, `docs/samples/`, `docs/screens/` (never read)
- `PROGRESS.md` last round; older rounds `docs/progress-archive.md`; decisions/limits `docs/notes/decisions.md`

## Run
- App: `npm run setup` once, then `npm run dev` (API + web). Production: `npm run build && npm start`.
- One frontend test file: `npm --prefix frontend exec vitest run src/lib/projectOps.test.ts`
- One backend test file: `cd backend && .venv/bin/python -m pytest -q tests/test_ass.py` (`-k name` for one test)
- Render snapshot: `npm --prefix render test`. All tests: `npm test`.

# Working rules (save tokens)
- Start every task by reading graphify-out/GRAPH_REPORT.md, then use `/graphify query`, `/graphify explain`
  or `/graphify path` to find the exact files. Don't grep or glob the whole repo, and don't open files "to look around".
- Read only the files you will change, plus at most 3 related ones. Read big files in parts (offset/limit).
- Don't print whole files, diffs or long logs in replies.
- Tests: run only the test files related to the change, and show only failures. Run the full suite once, at the end
  of the task, not after every edit.
- No Playwright, browser runs or screenshots unless the task says "Final check".
- Don't re-explain the plan or summarise each step. One short summary at the end of the task.
- PROGRESS.md: add at most 5 lines per task.
- If something is unclear, choose the sensible option, note it in one line in PROGRESS.md, and continue.

# Compact instructions
When compacting, keep: files changed, decisions, failing tests, next step. Drop: logs, file contents, test output.
