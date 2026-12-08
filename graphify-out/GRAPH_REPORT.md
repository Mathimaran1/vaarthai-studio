# Graph Report - bc  (2026-12-09)

## Corpus Check
- 232 files · ~206,866 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 6 file(s) not represented in the graph (top: (none) 4, .kiro 1, .css 1)

## Summary
- 2517 nodes · 8165 edges · 83 communities (77 shown, 6 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 151 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c8e06b32`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- textTemplates.ts
- ass_builder.py
- api.ts
- timing.py
- LayerProps.tsx
- storytelling.py
- Upload.tsx
- Font Download Scripts
- ffmpeg_service.py
- export.py
- Timeline.tsx
- layerOps.ts
- FriendlyError
- Editor.tsx
- Editor Left Panel
- projectOps.ts
- types.ts
- Project
- storyLooks.ts
- PropertiesPanel.tsx
- Frontend Dev Dependencies
- StoryPanels.tsx
- editorActions.ts
- premiumPresets.ts
- stackStyle.ts
- Canvas Caption Renderer
- compositor.ts
- fonts.ts
- check-background-ui.mjs
- captionAnim.ts
- TypeScript Config
- Root Package Scripts
- CaptionsPanel.tsx
- fx.ts
- premium.ts
- LineAnimTab.tsx
- compose.ts
- stack.test.ts
- main.py
- LayoutsPanel.tsx
- FxThumb.tsx
- parseCaptions.ts
- stackOps.ts
- ref_node_fs
- speech_timing.py
- BehindPersonPanel.tsx
- itemFx.ts
- StackOverlay.tsx
- stack.ts
- ref_node_path
- Player.tsx
- grade.ts
- test_google_timing.py
- PremiumEditor.tsx
- Caption
- word_align.py
- Home.tsx
- premiumStack.test.ts
- captionTiming.test.ts
- frame.test.ts
- beatOps.ts
- useEditor
- ui.tsx
- story.test.ts
- ExportDialog.tsx
- front.test.ts
- premiumPresets.ts
- Settings.tsx
- CompositorCanvas.tsx
- check-lines-together-ui.mjs
- check-overlay-ui.mjs
- overlayCore.ts
- CaptionTransform.tsx
- textblend.test.ts
- run-all.sh
- docker-start.sh
- check-overlay-parity.mjs
- check-caption-group-ui.mjs
- check-group-lines-ui.mjs
- check-clean-ui.mjs
- check-looks-ui.mjs

## God Nodes (most connected - your core abstractions)
1. `useProjectStore` - 107 edges
2. `useEditor` - 107 edges
3. `Project` - 54 edges
4. `react` - 54 edges
5. `FriendlyError` - 49 edges
6. `useSettings` - 48 edges
7. `Job` - 42 edges
8. `Timeline()` - 42 edges
9. `vitest` - 40 edges
10. `uid()` - 32 edges

## Surprising Connections (you probably didn't know these)
- `measure()` --calls--> `layoutLine()`  [EXTRACTED]
  render/premiumStack.test.ts → shared/stack.ts
- `boxes` --calls--> `layoutLine()`  [EXTRACTED]
  render/stack.test.ts → shared/stack.ts
- `newMediaLayer()` --calls--> `layoutFor()`  [EXTRACTED]
  frontend/src/lib/layerOps.ts → shared/layers.ts
- `setProp()` --calls--> `setKeyframe()`  [EXTRACTED]
  frontend/src/lib/layerOps.ts → shared/layers.ts
- `toggleKeyframe()` --calls--> `setKeyframe()`  [EXTRACTED]
  frontend/src/lib/layerOps.ts → shared/layers.ts

## Import Cycles
- None detected.

## Communities (83 total, 6 thin omitted)

### Community 0 - "textTemplates.ts"
Cohesion: 0.25
Nodes (20): easeOutCubic(), familyFor(), bignum(), clamp01(), countUp(), Ctx, drawTemplate(), endCard() (+12 more)

### Community 1 - "ass_builder.py"
Cohesion: 0.05
Nodes (68): Caption, CaptionStyle, Word, delete_user_font(), _anim_tags(), alpha(), fmt(), ass_color() (+60 more)

### Community 2 - "api.ts"
Cohesion: 0.14
Nodes (24): BrollPanel(), addGoogleKey(), ApiError, estimateTiming(), getJob(), getMedia(), listBackups(), listSfx() (+16 more)

### Community 3 - "timing.py"
Cohesion: 0.09
Nodes (22): JobCancelled, AudioClip, Clip, ExportAudio, ExportExtras, MediaItem, Project, TrackFlags (+14 more)

### Community 4 - "LayerProps.tsx"
Cohesion: 0.06
Nodes (39): photo, PRO, AdjustLayer, Animatable, ANIMATABLE, Animated, Base, Blend (+31 more)

### Community 5 - "storytelling.py"
Cohesion: 0.07
Nodes (34): add_google_key(), _add_key(), broll_suggest(), env_google_keys(), _env_stock_keys(), _file_stock_keys(), _google_data(), google_settings() (+26 more)

### Community 6 - "Upload.tsx"
Cohesion: 0.16
Nodes (23): backupProject(), truncateMedia(), uploadMedia(), UploadResult, key(), loadProject(), metaFor(), saveProject() (+15 more)

### Community 7 - "Font Download Scripts"
Cohesion: 0.06
Nodes (21): save_stock_keys(), fontconfig_env(), found(), video(), renamed(), test_import_static_and_variable_font(), presets(), test_premium_alignment_in_export() (+13 more)

### Community 8 - "ffmpeg_service.py"
Cohesion: 0.04
Nodes (52): Job, _process(), work(), atempo_chain(), _audio_out(), detect_speech_regions_ffmpeg(), duck_db_expr(), duck_expr() (+44 more)

### Community 9 - "export.py"
Cohesion: 0.06
Nodes (34): create_job(), run_job(), ExportRequest, compose_job(), duck_segments(), export(), _export(), finish() (+26 more)

### Community 10 - "Timeline.tsx"
Cohesion: 0.08
Nodes (30): ROW_H, ROW_H_COMPACT, DragState, Filmstrip(), ROW_COMPACT, ROW_FULL, Timeline(), TrackHead() (+22 more)

### Community 11 - "layerOps.ts"
Cohesion: 0.12
Nodes (36): COLORS, Drag, label(), LayerRow(), LayerTrackHead(), MainTransitions(), NewOverlayZone(), NONE (+28 more)

### Community 12 - "FriendlyError"
Cohesion: 0.04
Nodes (58): FriendlyError, _media_file(), cutout(), work(), CutoutRequest, _derived(), describe(), get_media() (+50 more)

### Community 13 - "Editor.tsx"
Cohesion: 0.24
Nodes (16): Toasts(), addCaptionAtPlayhead(), refreshMediaUntilReady(), captionSlot(), fixOverlaps(), overlappingIds(), placeNewCaption(), placeNewCaptionAnywhere() (+8 more)

### Community 14 - "Editor Left Panel"
Cohesion: 0.11
Nodes (27): PremiumStyles(), StylesPanel(), FitBox(), SavedLayout, ANIMATIONS, BUILTIN_PRESETS, DEPRECATED_PRESETS, FONTS (+19 more)

### Community 15 - "projectOps.ts"
Cohesion: 0.13
Nodes (29): FindReplaceDialog(), Check(), remapFrames(), CAPTION_GAP, countMatches(), deleteClip(), escapeRe(), findRegex() (+21 more)

### Community 16 - "types.ts"
Cohesion: 0.07
Nodes (35): img, proj, vid, main, MOVES, NEW, photo, proj (+27 more)

### Community 17 - "Project"
Cohesion: 0.09
Nodes (56): boxOf(), CropSide, LayerHandles(), NONE, Apply, applyMove(), applyZoom(), clipOverflow() (+48 more)

### Community 18 - "storyLooks.ts"
Cohesion: 0.09
Nodes (54): LookTile(), SAMPLE, sampleLines(), StackLooks(), squashedWords(), tileCrop(), applyLook(), canvasMeasure() (+46 more)

### Community 19 - "PropertiesPanel.tsx"
Cohesion: 0.11
Nodes (55): DELETE_LABEL, EffectsFields(), FIELD_LABELS, LayerProps(), MainClipExtras(), MediaFields(), MediaQuick(), PROPS (+47 more)

### Community 20 - "Frontend Dev Dependencies"
Cohesion: 0.07
Nodes (37): dependencies, idb-keyval@^6.3.0, react@^19.3.1, react-dom@^19.3.1, react-resizable-panels@^4.27.0, zundo@^2.3.0, zustand@^5.1.0, devDependencies (+29 more)

### Community 21 - "StoryPanels.tsx"
Cohesion: 0.12
Nodes (40): sampleEffect(), addTemplate(), addTemplatePreset(), AppliedBadge(), applyEffect(), applyTransition(), autoSfx(), brandData() (+32 more)

### Community 22 - "editorActions.ts"
Cohesion: 0.13
Nodes (27): pollJob(), addImportedMedia(), addMusic(), applyCaptions(), deleteKey(), deleteSelection(), ed(), importFiles() (+19 more)

### Community 23 - "premiumPresets.ts"
Cohesion: 0.33
Nodes (9): LooksPanel(), PanelGroup(), applyPack(), clearGrade(), isGrade(), Pack, PACKS, applyPreset() (+1 more)

### Community 24 - "stackStyle.ts"
Cohesion: 0.23
Nodes (11): BACKDROPS, Box, contrast(), lum(), nearestStyle(), pickBackdrop(), readsAnywhere(), scaleLines() (+3 more)

### Community 25 - "Canvas Caption Renderer"
Cohesion: 0.16
Nodes (23): boxRect(), captionBounds(), caseOf(), clamp(), Ctx, drawCaption(), drawFrostMask(), DrawOptions (+15 more)

### Community 26 - "compositor.ts"
Cohesion: 0.13
Nodes (29): activeSources(), BLEND, clipDrawer(), clipDuration(), clipFrame(), Ctx, drawAdjustLayer(), drawContain() (+21 more)

### Community 27 - "fonts.ts"
Cohesion: 0.14
Nodes (19): FontPicker(), byFamily, CAPTION_FONTS, cssFontFamily(), faceCss(), FONT_GROUPS, FontGroup, fontHasTamil() (+11 more)

### Community 29 - "captionAnim.ts"
Cohesion: 0.15
Nodes (20): animDurations(), AnimFrame, animOpacity(), animProgress(), AnimStyle, backOut(), captionAnimFrame(), clamp01() (+12 more)

### Community 30 - "TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+10 more)

### Community 31 - "Root Package Scripts"
Cohesion: 0.11
Nodes (18): description, devDependencies, concurrently@^9.0.0, playwright@1.55, name, private, scripts, build (+10 more)

### Community 32 - "CaptionsPanel.tsx"
Cohesion: 0.09
Nodes (56): addFrom(), afterAdd(), Block, BlockTimingDialog(), CaptionList(), CaptionListToolbar(), CaptionsPanel(), commitBlocks() (+48 more)

### Community 33 - "fx.ts"
Cohesion: 0.21
Nodes (18): pts(), chromaKey(), clamp01(), Ctx, drawOverlayEffects(), drawTransition(), easeInOutCubic(), edgePoints() (+10 more)

### Community 34 - "premium.ts"
Cohesion: 0.23
Nodes (18): PremiumCanvas(), sampleCaption(), Tile(), isCanvasCaption(), loadPremiumFonts(), newPresetId(), premiumFontsLoaded(), toRenderCaption() (+10 more)

### Community 35 - "LineAnimTab.tsx"
Cohesion: 0.09
Nodes (44): clampDur(), IN_CHIPS, LineAnimTab(), MORE_IN, Pick(), at(), m, applyAnimPreset() (+36 more)

### Community 36 - "compose.ts"
Cohesion: 0.23
Nodes (6): AnyCanvas, composeFrames(), ComposeJob, decodeSize(), VideoDecoder, registerFonts()

### Community 37 - "stack.test.ts"
Cohesion: 0.18
Nodes (11): @napi-rs/canvas, dependencies, @napi-rs/canvas@^1.2.1, name, private, scripts, samples, style-review (+3 more)

### Community 38 - "main.py"
Cohesion: 0.07
Nodes (14): get_job(), friendly_error_handler(), spa(), _family_and_weight(), list_system_fonts(), list_user_fonts(), system_font_file(), upload_font() (+6 more)

### Community 39 - "LayoutsPanel.tsx"
Cohesion: 0.14
Nodes (31): Anim, ed(), LayoutIcon(), LayoutsPanel(), loadAnim(), NEWER, Picking, targetMediaLayer() (+23 more)

### Community 40 - "FxThumb.tsx"
Cohesion: 0.16
Nodes (16): canvasOf(), FxThumb(), pictures(), restAt(), sceneFor(), ThumbShow, EMPTY_FX_TEXT, FxTarget (+8 more)

### Community 41 - "parseCaptions.ts"
Cohesion: 0.20
Nodes (23): blocks(), clean(), cleanBlockTimes(), isSrt(), isTimeBlocks(), isVtt(), normalise(), parseCaptions() (+15 more)

### Community 42 - "stackOps.ts"
Cohesion: 0.12
Nodes (44): LineHint(), LinePosition(), LinesTab(), NumberPopCard(), Range(), MoreMenu(), addLine(), applyLineStyleToAll() (+36 more)

### Community 43 - "ref_node_fs"
Cohesion: 0.04
Nodes (25): playwright, errors, [S, sample], errors, [S, sample, photo], errors, [S, sample, music], errors (+17 more)

### Community 46 - "speech_timing.py"
Cohesion: 0.09
Nodes (30): available(), align(), align_times(), best(), rate_cost(), _clip(), estimate(), lay_out() (+22 more)

### Community 47 - "BehindPersonPanel.tsx"
Cohesion: 0.12
Nodes (35): BackgroundPanel(), ed(), Pick, BehindPersonPanel(), captionsSpan(), cutoutMinutes(), cutRange(), defaultRange() (+27 more)

### Community 48 - "itemFx.ts"
Cohesion: 0.13
Nodes (32): AppliedFx(), setEffect(), update(), Applied, appliedItems(), appliedKeysFor(), AppliedKind, copy() (+24 more)

### Community 49 - "StackOverlay.tsx"
Cohesion: 0.17
Nodes (21): Box, boxOf(), Mode, StackBox(), useShift(), lineBoxes(), axisLock(), captionPos() (+13 more)

### Community 50 - "stack.ts"
Cohesion: 0.09
Nodes (30): autoStack(), autoStackCaption(), inDelay(), autoDelays(), BOX_H, clean(), Ctx, DEFAULT_KEYWORDS (+22 more)

### Community 51 - "ref_node_path"
Cohesion: 0.12
Nodes (11): backend, child, root, venvPy, out, root, sample, sizes (+3 more)

### Community 52 - "Player.tsx"
Cohesion: 0.15
Nodes (17): Box, BoxSelect(), fitBox(), MusicPlayers(), NO_SEGS, Player(), RATIO_NUM, useVoiceSegments() (+9 more)

### Community 53 - "grade.ts"
Cohesion: 0.11
Nodes (36): CHANNELS, CurvesEditor(), adjustColour(), clamp01(), filterById(), filterColour(), luma(), AT (+28 more)

### Community 54 - "test_google_timing.py"
Cohesion: 0.05
Nodes (34): build_body(), call_google(), chunk_audio(), _google_message(), key_ready(), KeyInvalid, KeyLimited, KeyPool (+26 more)

### Community 55 - "PremiumEditor.tsx"
Cohesion: 0.19
Nodes (13): Range(), EM, PremiumEditor(), Slider(), SOFT_SHADOW, TEXT_COLOURS, Toggle(), fromShown() (+5 more)

### Community 56 - "Caption"
Cohesion: 0.15
Nodes (13): cap(), cap(), measure(), storyProject(), premiumCap(), newCaption(), cap(), stacked() (+5 more)

### Community 57 - "word_align.py"
Cohesion: 0.10
Nodes (20): align_tokens(), sim(), _fix_spans(), normalise(), _proportional(), _put(), _settle_words(), similarity() (+12 more)

### Community 58 - "Home.tsx"
Cohesion: 0.22
Nodes (15): react-router-dom@^7.18.7, EPHEMERAL_TEXT, EphemeralBanner(), EphemeralNotice(), isEphemeral(), SystemCheck, systemCheck(), deleteProject() (+7 more)

### Community 59 - "premiumStack.test.ts"
Cohesion: 0.10
Nodes (16): ctx, cv, lines, mctx, measure(), mW, mY, pc (+8 more)

### Community 60 - "captionTiming.test.ts"
Cohesion: 0.11
Nodes (21): project(), GoogleTiming, project(), proj(), ADD_CAPTION_BLOCKED, project(), result, DEFAULT_STYLE (+13 more)

### Community 61 - "frame.test.ts"
Cohesion: 0.13
Nodes (18): BG, BLUE, checks, env, px(), rangedPx(), ranges, RED (+10 more)

### Community 62 - "beatOps.ts"
Cohesion: 0.25
Nodes (13): BeatSync(), EVERY, beatPunch(), beatTimes(), clearBeats(), decodeMono(), findBeats(), setBeatMarkers() (+5 more)

### Community 63 - "useEditor"
Cohesion: 0.09
Nodes (33): AutoStackDialog(), CAPTION_VIEWS, EFFECT_VIEWS, Group, GROUP_OF, IconC, LeftPanel(), MEDIA_VIEWS (+25 more)

### Community 64 - "ui.tsx"
Cohesion: 0.12
Nodes (22): RulerMarkers(), addOverlay(), DragGhost(), MediaPanel(), Tab, TINTS, ProjectName(), TopBar() (+14 more)

### Community 65 - "story.test.ts"
Cohesion: 0.11
Nodes (26): defaultMeasure(), cap, ctx, fams, ink(), PHRASE, story, storyCaption() (+18 more)

### Community 66 - "ExportDialog.tsx"
Cohesion: 0.14
Nodes (22): CaptionBox(), CaptionOverlay(), captionTextStyle(), Corner, DragMode, InlineEditor(), isCorner(), outlineShadow() (+14 more)

### Community 67 - "front.test.ts"
Cohesion: 0.22
Nodes (10): at(), centre(), env, front, layer(), lineScene(), normal, scene() (+2 more)

### Community 68 - "premiumPresets.ts"
Cohesion: 0.12
Nodes (12): ctx, Fill, FONT_FILES, pop, PREMIUM_FONT_CHOICES, PREMIUM_PRESETS, Preset, softShadow (+4 more)

### Community 69 - "Settings.tsx"
Cohesion: 0.23
Nodes (14): GoogleKeyInfo, GoogleStatus, googleStatus(), orderGoogleKeys(), removeGoogleKey(), saveStockKeys(), StockStatus, stockStatus() (+6 more)

### Community 70 - "CompositorCanvas.tsx"
Cohesion: 0.24
Nodes (7): CompositorCanvas(), makeCanvas(), buildScene(), SourcePool, CompositorEnv, Scene, CanvasLike

### Community 71 - "check-lines-together-ui.mjs"
Cohesion: 0.29
Nodes (3): dlg, errors, [S, sample]

### Community 72 - "check-overlay-ui.mjs"
Cohesion: 0.33
Nodes (5): errors, fileInput, layer(), [S, starter, green, photo, bad], st()

### Community 73 - "overlayCore.ts"
Cohesion: 0.10
Nodes (21): job, FONTS_DIR, needsMask(), overlayFrames(), OverlayJob, ROOT, writeFrames(), out (+13 more)

### Community 74 - "CaptionTransform.tsx"
Cohesion: 0.39
Nodes (11): CaptionTransform(), resize(), sizeOf(), FieldRow(), safeY(), applyStackedToAll(), isStacked(), maxSize() (+3 more)

### Community 75 - "textblend.test.ts"
Cohesion: 0.33
Nodes (6): env, full, half, layer(), render(), TextLayer

### Community 78 - "check-overlay-parity.mjs"
Cohesion: 0.29
Nodes (6): errors, LIMIT, project, [projectFile, exportFile, outDir, starter], results, TIMES

### Community 80 - "check-group-lines-ui.mjs"
Cohesion: 0.33
Nodes (4): dlg, errors, [S, sample], texts

### Community 81 - "check-clean-ui.mjs"
Cohesion: 0.60
Nodes (4): errors, probe(), shot(), step()

### Community 82 - "check-looks-ui.mjs"
Cohesion: 0.40
Nodes (3): dlg, errors, [S, sample]

## Knowledge Gaps
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `playwright` connect `ref_node_fs` to `check-lines-together-ui.mjs`, `check-overlay-ui.mjs`, `overlayCore.ts`, `check-overlay-parity.mjs`, `check-caption-group-ui.mjs`, `check-group-lines-ui.mjs`, `check-clean-ui.mjs`, `check-looks-ui.mjs`, `ref_node_path`, `check-background-ui.mjs`, `Root Package Scripts`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `FriendlyError` (e.g. with `friendly_error_handler()` and `VideoMatter`) actually correct?**
  _`FriendlyError` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `ass_builder.py` be split into smaller, more focused modules?**
  _Cohesion score 0.05090909090909091 - nodes in this community are weakly interconnected._
- **Why does `useProjectStore` connect `PropertiesPanel.tsx` to `api.ts`, `Timeline.tsx`, `layerOps.ts`, `Editor.tsx`, `Editor Left Panel`, `projectOps.ts`, `Project`, `storyLooks.ts`, `StoryPanels.tsx`, `editorActions.ts`, `premiumPresets.ts`, `CaptionsPanel.tsx`, `premium.ts`, `LineAnimTab.tsx`, `LayoutsPanel.tsx`, `FxThumb.tsx`, `stackOps.ts`, `BehindPersonPanel.tsx`, `itemFx.ts`, `StackOverlay.tsx`, `Player.tsx`, `PremiumEditor.tsx`, `Caption`, `captionTiming.test.ts`, `beatOps.ts`, `useEditor`, `ui.tsx`, `ExportDialog.tsx`, `CompositorCanvas.tsx`, `CaptionTransform.tsx`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Should `api.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13538461538461538 - nodes in this community are weakly interconnected._
- **Why does `useEditor` connect `useEditor` to `api.ts`, `Timeline.tsx`, `layerOps.ts`, `Editor.tsx`, `Editor Left Panel`, `projectOps.ts`, `Project`, `storyLooks.ts`, `PropertiesPanel.tsx`, `StoryPanels.tsx`, `editorActions.ts`, `premiumPresets.ts`, `fonts.ts`, `CaptionsPanel.tsx`, `premium.ts`, `LineAnimTab.tsx`, `LayoutsPanel.tsx`, `FxThumb.tsx`, `stackOps.ts`, `BehindPersonPanel.tsx`, `itemFx.ts`, `StackOverlay.tsx`, `Player.tsx`, `PremiumEditor.tsx`, `Caption`, `captionTiming.test.ts`, `beatOps.ts`, `ui.tsx`, `ExportDialog.tsx`, `CompositorCanvas.tsx`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `timing.py` be split into smaller, more focused modules?**
  _Cohesion score 0.09487179487179487 - nodes in this community are weakly interconnected._