# Graph Report - bc  (2026-12-05)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1308 nodes · 4111 edges · 46 communities (44 shown, 2 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 111 edges (avg confidence: 0.91)
- Token cost: 33,279 input · 595 output

## Community Hubs (Navigation)
- Compositor Canvas Preview
- Caption Fonts & Styles
- Frontend API Client
- Backend Data Models
- Layer Operations
- Backend App Configuration
- Tanglish Conversion & LLM
- Font Download Scripts
- FFmpeg Media Processing
- Background Job Runner
- Timeline UI
- Errors & Media Router
- Caption Generation Router
- Caption Overlay & Export
- Editor Left Panel
- Caption Editing Operations
- Editor Shell & Actions
- Job Cancellation & Whisper
- Caption Timing Service
- Premium Properties Editor
- Frontend Dev Dependencies
- Story Effects Panels
- Layer Properties Panel
- Captions Panel
- Overlay Frame Rendering
- Canvas Caption Renderer
- Layer Track Rows
- Font Picker & Registry
- Playwright Overlay Checks
- Editor Store & Handles
- TypeScript Config
- Root Package Scripts
- Caption File Parsing
- Dev Launcher Scripts
- Premium Canvas Styles
- Frontend Runtime Dependencies
- Video Frame Composition
- Render Package Config
- System & Project Backups
- Media Panel Layers
- Premium Caption Presets
- Time Formatting Utilities
- Frontend NPM Scripts
- Text Templates

## God Nodes (most connected - your core abstractions)
1. `useEditor` - 71 edges
2. `useProjectStore` - 62 edges
3. `FriendlyError` - 41 edges
4. `Job` - 36 edges
5. `useSettings` - 35 edges
6. `Timeline()` - 33 edges
7. `react` - 31 edges
8. `Editor()` - 27 edges
9. `_export()` - 27 edges
10. `uid()` - 23 edges

## Surprising Connections (you probably didn't know these)
- `render()` --indirect_call--> `H()`  [INFERRED]
  render/samples.ts → frontend/src/components/LayerProps.tsx
- `composeFrames()` --calls--> `activeSources()`  [EXTRACTED]
  render/compose.ts → shared/compositor.ts
- `composeFrames()` --calls--> `drawFrame()`  [EXTRACTED]
  render/compose.ts → shared/compositor.ts
- `boxOf()` --calls--> `animatedProps()`  [EXTRACTED]
  frontend/src/components/LayerHandles.tsx → shared/layers.ts
- `LayerHandles()` --calls--> `animatedProps()`  [EXTRACTED]
  frontend/src/components/LayerHandles.tsx → shared/layers.ts

## Import Cycles
- None detected.

## Communities (46 total, 2 thin omitted)

### Community 0 - "Compositor Canvas Preview"
Cohesion: 0.06
Nodes (70): CompositorCanvas(), makeCanvas(), buildScene(), SourcePool, Project, activeSources(), BLEND, clipDrawer() (+62 more)

### Community 1 - "Caption Fonts & Styles"
Cohesion: 0.06
Nodes (45): Caption, CaptionStyle, Word, delete_user_font(), _family_and_weight(), list_user_fonts(), upload_font(), _anim_tags() (+37 more)

### Community 2 - "Frontend API Client"
Cohesion: 0.07
Nodes (63): run(), ApiError, backupProject(), cancelJob(), convertCaptions(), ExportResult, GenerateOptions, GenerateResult (+55 more)

### Community 3 - "Backend Data Models"
Cohesion: 0.07
Nodes (28): AudioClip, Clip, ConvertRequest, ExportExtras, ExportRequest, GenerateRequest, MediaItem, Project (+20 more)

### Community 4 - "Layer Operations"
Cohesion: 0.06
Nodes (46): applyLayout(), applyMotion(), DEFAULT_NAME, layersOf(), removeLayer(), setProp(), photo, toggleKeyframe() (+38 more)

### Community 5 - "Backend App Configuration"
Cohesion: 0.06
Nodes (14): friendly_error_handler(), spa(), ImportReq, _keys(), KeysReq, list_sfx(), normalise(), save_stock_keys() (+6 more)

### Community 6 - "Tanglish Conversion & LLM"
Cohesion: 0.11
Nodes (29): SpellingStyle, WordListEntry, _generate(), broll_suggest(), apply_word_list(), _chat_json(), convert(), heuristic_key_phrases() (+21 more)

### Community 7 - "Font Download Scripts"
Cohesion: 0.08
Nodes (19): build_project(), main(), main_video(), upload(), wait(), ff(), main(), make_assets() (+11 more)

### Community 8 - "FFmpeg Media Processing"
Cohesion: 0.08
Nodes (21): work(), check(), atempo_chain(), available(), build_timeline_audio(), escape_filter_path(), extract_audio(), make_alpha_proxy() (+13 more)

### Community 9 - "Background Job Runner"
Cohesion: 0.09
Nodes (16): create_job(), run_job(), remove_bg(), work(), reverse(), test_export_cancel(), test_full_flow(), video() (+8 more)

### Community 10 - "Timeline UI"
Cohesion: 0.08
Nodes (36): LayerTrackHead(), MainTransitions(), ROW_H, ROW_H_COMPACT, DragState, Filmstrip(), ROW_COMPACT, ROW_FULL (+28 more)

### Community 11 - "Errors & Media Router"
Cohesion: 0.09
Nodes (14): FriendlyError, _derived(), describe(), _kind_for(), _start_processing(), truncate_first(), upload(), stock_import() (+6 more)

### Community 12 - "Caption Generation Router"
Cohesion: 0.11
Nodes (21): convert(), generate(), sync(), _timeline_audio(), compose_job(), _media_file(), get_media(), get_thumbs() (+13 more)

### Community 13 - "Caption Overlay & Export"
Cohesion: 0.11
Nodes (30): CaptionBox(), CaptionOverlay(), DragMode, InlineEditor(), outlineShadow(), outStyle(), DIMS, estimateMB() (+22 more)

### Community 14 - "Editor Left Panel"
Cohesion: 0.13
Nodes (33): captionTextStyle(), IconC, LeftPanel(), MEDIA_VIEWS, QuickSettings(), TABS, TextPanel(), MediaPanel() (+25 more)

### Community 15 - "Caption Editing Operations"
Cohesion: 0.15
Nodes (32): CaptionList(), FindReplaceDialog(), CAPTION_GAP, clipAt(), clipDur(), countMatches(), deleteClip(), distributeWords() (+24 more)

### Community 16 - "Editor Shell & Actions"
Cohesion: 0.15
Nodes (29): TopBar(), Logo(), Toasts(), getMedia(), pollJob(), addCaptionAtPlayhead(), addImportedMedia(), deleteSelection() (+21 more)

### Community 17 - "Job Cancellation & Whisper"
Cohesion: 0.10
Nodes (15): Job, JobCancelled, detect_speech_regions_ffmpeg(), available(), _download_file(), ensure_model(), on_bytes(), _get_model() (+7 more)

### Community 18 - "Caption Timing Service"
Cohesion: 0.12
Nodes (21): GenerateOptions, on_segment(), chunk_captions(), default_y(), distribute(), _interpolate(), map_words(), new_id() (+13 more)

### Community 19 - "Premium Properties Editor"
Cohesion: 0.17
Nodes (24): PremiumEditor(), Row(), Slider(), SOFT_SHADOW, Toggle(), AnimationTab(), AnimGrid(), CaptionProps() (+16 more)

### Community 20 - "Frontend Dev Dependencies"
Cohesion: 0.12
Nodes (22): devDependencies, autoprefixer@^10.7.1, postcss@^8.5.34, tailwindcss@^3.4.19, @types/react@^19.3.3, @types/react-dom@^19.3.0, typescript@^7.0.2, vite@^8.4.1 (+14 more)

### Community 21 - "Story Effects Panels"
Cohesion: 0.24
Nodes (22): applyEffect(), applyTransition(), autoSfx(), BrollPanel(), ed(), EffectsPanel(), LayoutIcon(), LayoutsPanel() (+14 more)

### Community 22 - "Layer Properties Panel"
Cohesion: 0.28
Nodes (22): EffectsFields(), FIELD_LABELS, H(), LayerProps(), MainClipExtras(), MediaFields(), PROPS, RemoveBackground() (+14 more)

### Community 23 - "Captions Panel"
Cohesion: 0.19
Nodes (21): addParsed(), AutoCaptions(), run(), showError(), CAPTION_VIEWS, CaptionsPanel(), LocalCaptions(), handle() (+13 more)

### Community 24 - "Overlay Frame Rendering"
Cohesion: 0.17
Nodes (13): job, FONTS_DIR, needsMask(), overlayFrames(), OverlayJob, ROOT, writeFrames(), out (+5 more)

### Community 25 - "Canvas Caption Renderer"
Cohesion: 0.17
Nodes (21): boxRect(), caseOf(), clamp(), Ctx, drawCaption(), drawFrostMask(), DrawOptions, easeOut() (+13 more)

### Community 26 - "Layer Track Rows"
Cohesion: 0.16
Nodes (20): addKeyPhraseLayers(), COLORS, Drag, label(), LayerRow(), NewOverlayZone(), NONE, r3() (+12 more)

### Community 27 - "Font Picker & Registry"
Cohesion: 0.16
Nodes (17): FontPicker(), byFamily, CAPTION_FONTS, cssFontFamily(), faceCss(), FONT_GROUPS, FontGroup, fontHasTamil() (+9 more)

### Community 28 - "Playwright Overlay Checks"
Cohesion: 0.10
Nodes (15): playwright, errors, LIMIT, project, [projectFile, exportFile, outDir, starter], results, TIMES, errors (+7 more)

### Community 29 - "Editor Store & Handles"
Cohesion: 0.12
Nodes (17): boxOf(), CropSide, LayerHandles(), NONE, BackgroundTask, CaptionsTab, EditorState, LeftPanel (+9 more)

### Community 30 - "TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+10 more)

### Community 31 - "Root Package Scripts"
Cohesion: 0.11
Nodes (18): description, devDependencies, concurrently@^9.0.0, playwright@1.55, name, private, scripts, build (+10 more)

### Community 32 - "Caption File Parsing"
Cohesion: 0.28
Nodes (16): blocks(), clean(), isSrt(), isVtt(), normalise(), parseCaptions(), parseCueBlocks(), ParsedCaption (+8 more)

### Community 33 - "Dev Launcher Scripts"
Cohesion: 0.13
Nodes (11): backend, child, root, venvPy, out, root, sample, sizes (+3 more)

### Community 34 - "Premium Canvas Styles"
Cohesion: 0.34
Nodes (11): PremiumCanvas(), sampleCaption(), Tile(), loadPremiumFonts(), premiumBounds(), premiumFontsLoaded(), toRenderCaption(), videoBackdrop() (+3 more)

### Community 35 - "Frontend Runtime Dependencies"
Cohesion: 0.15
Nodes (13): dependencies, idb-keyval@^6.3.0, react@^19.3.1, react-dom@^19.3.1, react-resizable-panels@^4.27.0, react-router-dom@^7.18.7, zundo@^2.3.0, zustand@^5.1.0 (+5 more)

### Community 36 - "Video Frame Composition"
Cohesion: 0.23
Nodes (6): AnyCanvas, composeFrames(), ComposeJob, decodeSize(), VideoDecoder, registerFonts()

### Community 37 - "Render Package Config"
Cohesion: 0.20
Nodes (10): @napi-rs/canvas, dependencies, @napi-rs/canvas@^1.2.1, name, private, scripts, samples, test (+2 more)

### Community 38 - "System & Project Backups"
Cohesion: 0.27
Nodes (5): get_job(), job_cancel(), job_status(), list_projects(), save_project()

### Community 39 - "Media Panel Layers"
Cohesion: 0.31
Nodes (8): addOverlay(), Tab, TINTS, newAdjustLayer(), newMediaLayer(), newSfx(), r3(), uid()

### Community 40 - "Premium Caption Presets"
Cohesion: 0.22
Nodes (7): Fill, FONT_FILES, pop, PREMIUM_FONT_CHOICES, PREMIUM_PRESETS, softShadow, TAMIL_FAMILY

### Community 41 - "Time Formatting Utilities"
Cohesion: 0.60
Nodes (4): formatClock(), formatShort(), pad(), vitest

### Community 42 - "Frontend NPM Scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, preview, test

### Community 43 - "Text Templates"
Cohesion: 0.60
Nodes (5): addTemplate(), brandData(), TemplatesSection(), TemplateThumb(), newTextLayer()

## Knowledge Gaps
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `playwright` connect `Playwright Overlay Checks` to `Overlay Frame Rendering`, `Dev Launcher Scripts`, `Root Package Scripts`?**
  _High betweenness centrality (0.027) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `FriendlyError` (e.g. with `friendly_error_handler()` and `to_tanglish()`) actually correct?**
  _`FriendlyError` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `Compositor Canvas Preview` be split into smaller, more focused modules?**
  _Cohesion score 0.06455696202531645 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Caption Overlay & Export` to `Compositor Canvas Preview`, `Premium Canvas Styles`, `Frontend Runtime Dependencies`, `Frontend API Client`, `Media Panel Layers`, `Timeline UI`, `Editor Left Panel`, `Caption Editing Operations`, `Editor Shell & Actions`, `Premium Properties Editor`, `Frontend Dev Dependencies`, `Story Effects Panels`, `Layer Properties Panel`, `Captions Panel`, `Layer Track Rows`, `Font Picker & Registry`, `Editor Store & Handles`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._
- **Are the 20 inferred relationships involving `Job` (e.g. with `_generate()` and `_timeline_audio()`) actually correct?**
  _`Job` has 20 INFERRED edges - model-reasoned connections that need verification._
- **Should `Caption Fonts & Styles` be split into smaller, more focused modules?**
  _Cohesion score 0.06198198198198198 - nodes in this community are weakly interconnected._
- **Why does `useEditor` connect `Editor Left Panel` to `Compositor Canvas Preview`, `Premium Canvas Styles`, `Media Panel Layers`, `Timeline UI`, `Caption Overlay & Export`, `Caption Editing Operations`, `Editor Shell & Actions`, `Premium Properties Editor`, `Story Effects Panels`, `Layer Properties Panel`, `Captions Panel`, `Layer Track Rows`, `Font Picker & Registry`, `Editor Store & Handles`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._