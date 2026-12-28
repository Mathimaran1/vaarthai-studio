# Graph Report - bc  (2026-12-08)

## Corpus Check
- 231 files · ~204,990 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 6 file(s) not represented in the graph (top: (none) 4, .kiro 1, .css 1)

## Summary
- 2509 nodes · 8138 edges · 74 communities (70 shown, 4 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 151 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0f14ff11`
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
- anim.py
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
- Layer Properties Panel
- premiumPresets.ts
- stackStyle.ts
- Canvas Caption Renderer
- compositor.ts
- fonts.ts
- playwright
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
- layerOps.ts
- FxThumb.tsx
- parseCaptions.ts
- stackOps.ts
- ref_node_fs
- speech_timing.py
- BehindPersonPanel.tsx
- itemFx.ts
- CaptionOverlay.tsx
- stack.test.ts
- ref_node_path
- editorStore.ts
- grade.ts
- test_google_timing.py
- PremiumEditor.tsx
- premiumLines.test.ts
- word_align.py
- Home.tsx
- premiumStack.test.ts
- emptyProject
- frame.test.ts
- beatOps.ts
- addCaptionAtPlayhead
- SliderField.tsx
- screenColour.ts
- overlay_assets.py
- front.test.ts
- check-lines-together-ui.mjs
- check-overlay-ui.mjs
- overlayCore.ts
- run-all.sh
- docker-start.sh
- check-group-lines-ui.mjs

## God Nodes (most connected - your core abstractions)
1. `useEditor` - 107 edges
2. `useProjectStore` - 107 edges
3. `Project` - 54 edges
4. `react` - 54 edges
5. `FriendlyError` - 49 edges
6. `useSettings` - 48 edges
7. `Job` - 42 edges
8. `Timeline()` - 42 edges
9. `vitest` - 39 edges
10. `uid()` - 32 edges

## Surprising Connections (you probably didn't know these)
- `main()` --uses--> `ExportRequest`  [INFERRED]
  scripts/style_sheet.py → backend/models.py
- `main()` --calls--> `create_job()`  [INFERRED]
  scripts/style_sheet.py → backend/jobs.py
- `measure()` --calls--> `layoutLine()`  [EXTRACTED]
  render/premiumStack.test.ts → shared/stack.ts
- `boxes` --calls--> `layoutLine()`  [EXTRACTED]
  render/stack.test.ts → shared/stack.ts
- `main()` --indirect_call--> `run_job()`  [INFERRED]
  scripts/style_sheet.py → backend/jobs.py

## Import Cycles
- None detected.

## Communities (74 total, 4 thin omitted)

### Community 0 - "textTemplates.ts"
Cohesion: 0.11
Nodes (36): cache, TEMPLATE_GROUPS, TemplateGroup, templateThumb(), TEXT_TEMPLATE_PRESETS, TextTemplatePreset, alphaBBox(), drawContain() (+28 more)

### Community 1 - "ass_builder.py"
Cohesion: 0.06
Nodes (65): Caption, CaptionStyle, Word, premium_to_simple(), _anim_tags(), alpha(), fmt(), ass_color() (+57 more)

### Community 2 - "api.ts"
Cohesion: 0.09
Nodes (41): run(), addGoogleKey(), ApiError, estimateTiming(), ExportResult, findSubject(), getJob(), getMedia() (+33 more)

### Community 3 - "timing.py"
Cohesion: 0.12
Nodes (16): JobCancelled, Project, duck_segments(), align(), AlignBlock, AlignReq, estimate(), EstimateReq (+8 more)

### Community 4 - "LayerProps.tsx"
Cohesion: 0.06
Nodes (48): DELETE_LABEL, FIELD_LABELS, PROPS, propUnit(), TransformFields(), setProp(), photo, toggleKeyframe() (+40 more)

### Community 5 - "storytelling.py"
Cohesion: 0.07
Nodes (34): add_google_key(), _add_key(), broll_suggest(), env_google_keys(), _env_stock_keys(), _file_stock_keys(), _google_data(), google_settings() (+26 more)

### Community 6 - "Upload.tsx"
Cohesion: 0.16
Nodes (24): backupProject(), truncateMedia(), uploadMedia(), UploadResult, deleteProject(), key(), listProjects(), loadProject() (+16 more)

### Community 7 - "Font Download Scripts"
Cohesion: 0.06
Nodes (20): save_stock_keys(), fontconfig_env(), found(), video(), renamed(), test_import_static_and_variable_font(), build_project(), main() (+12 more)

### Community 8 - "ffmpeg_service.py"
Cohesion: 0.04
Nodes (51): Job, work(), atempo_chain(), _audio_out(), detect_speech_regions_ffmpeg(), duck_db_expr(), duck_expr(), escape_filter_path() (+43 more)

### Community 9 - "export.py"
Cohesion: 0.06
Nodes (39): create_job(), run_job(), AudioClip, Clip, ExportAudio, ExportExtras, ExportRequest, MediaItem (+31 more)

### Community 10 - "Timeline.tsx"
Cohesion: 0.07
Nodes (50): LayerTrackHead(), NewOverlayZone(), ROW_H, ROW_H_COMPACT, RulerMarkers(), update(), addOverlay(), DragGhost() (+42 more)

### Community 11 - "anim.py"
Cohesion: 0.06
Nodes (27): work(), clean_mask(), cut_out_person(), emit(), put(), reader(), despill(), find_subject() (+19 more)

### Community 12 - "FriendlyError"
Cohesion: 0.08
Nodes (33): FriendlyError, compose_job(), _media_file(), cutout(), CutoutRequest, _derived(), describe(), get_media() (+25 more)

### Community 13 - "Editor.tsx"
Cohesion: 0.12
Nodes (30): FindReplaceDialog(), LeftPanel(), KEYS, ShortcutsDialog(), Check(), Dialog(), Toasts(), pollJob() (+22 more)

### Community 14 - "Editor Left Panel"
Cohesion: 0.08
Nodes (37): CAPTION_VIEWS, EFFECT_VIEWS, Group, GROUP_OF, IconC, MEDIA_VIEWS, QuickSettings(), SHORT (+29 more)

### Community 15 - "projectOps.ts"
Cohesion: 0.11
Nodes (39): ADD_CAPTION_BLOCKED, ImportTarget, splitAtPlayhead(), trimAtPlayhead(), addMusicAt(), CAPTION_GAP, clampCaption(), clipAt() (+31 more)

### Community 16 - "types.ts"
Cohesion: 0.07
Nodes (25): img, proj, vid, song, vid, BackgroundTask, CaptionsTab, EditorState (+17 more)

### Community 17 - "Project"
Cohesion: 0.14
Nodes (40): boxOf(), CropSide, LayerHandles(), NONE, Apply, applyMove(), applyZoom(), clipOverflow() (+32 more)

### Community 18 - "storyLooks.ts"
Cohesion: 0.05
Nodes (82): LookTile(), SAMPLE, sampleLines(), StackLooks(), cap(), measure(), storyProject(), BACKDROPS (+74 more)

### Community 19 - "PropertiesPanel.tsx"
Cohesion: 0.16
Nodes (24): DIMS, AnimationTab(), AnimGrid(), AnimTile(), ApplyAllFooter(), CaptionProps(), captionTabs(), EMOJIS (+16 more)

### Community 20 - "Frontend Dev Dependencies"
Cohesion: 0.06
Nodes (39): dependencies, idb-keyval@^6.3.0, react@^19.3.1, react-dom@^19.3.1, react-resizable-panels@^4.27.0, react-router-dom@^7.18.7, zundo@^2.3.0, zustand@^5.1.0 (+31 more)

### Community 21 - "StoryPanels.tsx"
Cohesion: 0.10
Nodes (49): sampleEffect(), COLORS, Drag, label(), LayerRow(), NONE, r3(), RowProps (+41 more)

### Community 22 - "Layer Properties Panel"
Cohesion: 0.18
Nodes (24): AppliedFx(), setEffect(), update(), EffectsFields(), LayerProps(), MainClipExtras(), MediaFields(), MediaQuick() (+16 more)

### Community 23 - "premiumPresets.ts"
Cohesion: 0.27
Nodes (10): LooksPanel(), applyPack(), clearGrade(), isGrade(), Pack, PACKS, BUILTIN_PRESETS, stacked() (+2 more)

### Community 24 - "stackStyle.ts"
Cohesion: 0.19
Nodes (21): CaptionTransform(), resize(), sizeOf(), ColorDot(), TextTab(), safeY(), applyStackedToAll(), Box (+13 more)

### Community 25 - "Canvas Caption Renderer"
Cohesion: 0.11
Nodes (32): boxRect(), captionBounds(), caseOf(), clamp(), Ctx, drawCaption(), drawFrostMask(), DrawOptions (+24 more)

### Community 26 - "compositor.ts"
Cohesion: 0.10
Nodes (34): covers(), activeSources(), BLEND, clampN(), clipDrawer(), clipDuration(), clipFrame(), Ctx (+26 more)

### Community 27 - "fonts.ts"
Cohesion: 0.13
Nodes (19): FontPicker(), byFamily, CAPTION_FONTS, cssFontFamily(), faceCss(), FONT_GROUPS, FontGroup, fontHasTamil() (+11 more)

### Community 28 - "playwright"
Cohesion: 0.05
Nodes (22): playwright, errors, [S, sample], errors, [S, sample, music], errors, [S, sample], errors (+14 more)

### Community 29 - "captionAnim.ts"
Cohesion: 0.13
Nodes (22): DEFAULT_STYLE, STYLE_SECTIONS, animDurations(), AnimFrame, animOpacity(), animProgress(), AnimStyle, backOut() (+14 more)

### Community 30 - "TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+10 more)

### Community 31 - "Root Package Scripts"
Cohesion: 0.11
Nodes (18): description, devDependencies, concurrently@^9.0.0, playwright@1.55, name, private, scripts, build (+10 more)

### Community 32 - "CaptionsPanel.tsx"
Cohesion: 0.09
Nodes (55): addFrom(), afterAdd(), Block, BlockTimingDialog(), CaptionListToolbar(), CaptionsPanel(), commitBlocks(), commitBlocksGoogle() (+47 more)

### Community 33 - "fx.ts"
Cohesion: 0.20
Nodes (19): pts(), chromaKey(), clamp01(), Ctx, drawOverlayEffects(), drawTransition(), easeInOutCubic(), easeOutCubic() (+11 more)

### Community 34 - "premium.ts"
Cohesion: 0.23
Nodes (13): CompositorCanvas(), makeCanvas(), PremiumCanvas(), isCanvasCaption(), loadPremiumFonts(), premiumBounds(), premiumFontsLoaded(), toRenderCaption() (+5 more)

### Community 35 - "LineAnimTab.tsx"
Cohesion: 0.06
Nodes (69): clampDur(), IN_CHIPS, LineAnimTab(), MORE_IN, Pick(), Range(), FieldRow(), at() (+61 more)

### Community 36 - "compose.ts"
Cohesion: 0.24
Nodes (5): AnyCanvas, composeFrames(), ComposeJob, decodeSize(), VideoDecoder

### Community 37 - "stack.test.ts"
Cohesion: 0.18
Nodes (11): @napi-rs/canvas, dependencies, @napi-rs/canvas@^1.2.1, name, private, scripts, samples, style-review (+3 more)

### Community 38 - "main.py"
Cohesion: 0.06
Nodes (18): get_job(), friendly_error_handler(), spa(), delete_user_font(), _family_and_weight(), list_system_fonts(), list_user_fonts(), system_font_file() (+10 more)

### Community 39 - "layerOps.ts"
Cohesion: 0.08
Nodes (61): Anim, ed(), LayoutIcon(), LayoutsPanel(), loadAnim(), Picking, targetMediaLayer(), toast() (+53 more)

### Community 40 - "FxThumb.tsx"
Cohesion: 0.21
Nodes (12): canvasOf(), FxThumb(), pictures(), restAt(), sceneFor(), ThumbShow, setup(), applyMotion() (+4 more)

### Community 41 - "parseCaptions.ts"
Cohesion: 0.11
Nodes (34): ProjectName(), TopBar(), Logo(), blocks(), clean(), cleanBlockTimes(), isSrt(), isTimeBlocks() (+26 more)

### Community 42 - "stackOps.ts"
Cohesion: 0.09
Nodes (58): SplitToLinesCard(), LineHint(), LinePosition(), LinesTab(), NumberPopCard(), Range(), addLine(), applyLineStyleToAll() (+50 more)

### Community 43 - "ref_node_fs"
Cohesion: 0.05
Nodes (22): job, OverlayJob, errors, [S, sample], errors, [S, sample, photo], errors, [S, sample] (+14 more)

### Community 46 - "speech_timing.py"
Cohesion: 0.12
Nodes (23): available(), probe(), align(), align_times(), best(), rate_cost(), _clip(), estimate() (+15 more)

### Community 47 - "BehindPersonPanel.tsx"
Cohesion: 0.18
Nodes (25): BackgroundPanel(), ed(), Pick, BehindPersonPanel(), captionsSpan(), cutoutMinutes(), cutRange(), defaultRange() (+17 more)

### Community 48 - "itemFx.ts"
Cohesion: 0.12
Nodes (34): addEffects(), Applied, appliedItems(), appliedKeysFor(), AppliedKind, copy(), effectName(), effectsOf() (+26 more)

### Community 49 - "CaptionOverlay.tsx"
Cohesion: 0.14
Nodes (28): CaptionBox(), CaptionOverlay(), captionTextStyle(), Corner, DragMode, InlineEditor(), isCorner(), outlineShadow() (+20 more)

### Community 50 - "stack.test.ts"
Cohesion: 0.18
Nodes (8): boxes, cap, ctx, cv, fams, lines, py, STORY_STACK

### Community 51 - "ref_node_path"
Cohesion: 0.13
Nodes (11): backend, child, root, venvPy, out, root, sample, sizes (+3 more)

### Community 52 - "editorStore.ts"
Cohesion: 0.09
Nodes (38): Box, BoxSelect(), dB(), estimateMB(), ExportDialog(), loudnessLine(), MBPS, Res (+30 more)

### Community 53 - "grade.ts"
Cohesion: 0.10
Nodes (37): CHANNELS, CurvesEditor(), Adjust, ADJUST_SLIDERS, adjustColour(), clamp01(), Filter, filterById() (+29 more)

### Community 54 - "test_google_timing.py"
Cohesion: 0.05
Nodes (33): build_body(), call_google(), _google_message(), key_ready(), KeyInvalid, KeyLimited, KeyPool, mask() (+25 more)

### Community 55 - "PremiumEditor.tsx"
Cohesion: 0.18
Nodes (17): EM, PremiumEditor(), Slider(), SOFT_SHADOW, TEXT_COLOURS, Toggle(), PremiumStyles(), sampleCaption() (+9 more)

### Community 56 - "premiumLines.test.ts"
Cohesion: 0.36
Nodes (7): premiumCap(), captionPos(), isStackedCap(), nudgeCaptionPx(), r4(), setCaptionPos(), setLinesProp()

### Community 57 - "word_align.py"
Cohesion: 0.10
Nodes (20): align_tokens(), sim(), _fix_spans(), normalise(), _proportional(), _put(), _settle_words(), similarity() (+12 more)

### Community 58 - "Home.tsx"
Cohesion: 0.32
Nodes (10): EPHEMERAL_TEXT, EphemeralBanner(), EphemeralNotice(), isEphemeral(), SystemCheck, systemCheck(), setPendingFile(), Home() (+2 more)

### Community 59 - "premiumStack.test.ts"
Cohesion: 0.10
Nodes (16): ctx, cv, lines, mctx, measure(), mW, mY, pc (+8 more)

### Community 60 - "emptyProject"
Cohesion: 0.25
Nodes (7): project(), GoogleTiming, project(), proj(), project(), result, emptyProject()

### Community 61 - "frame.test.ts"
Cohesion: 0.13
Nodes (18): BG, BLUE, checks, env, px(), rangedPx(), ranges, RED (+10 more)

### Community 62 - "beatOps.ts"
Cohesion: 0.16
Nodes (17): BeatSync(), EVERY, beatPunch(), beatTimes(), clearBeats(), decodeMono(), findBeats(), setBeatMarkers() (+9 more)

### Community 63 - "addCaptionAtPlayhead"
Cohesion: 0.24
Nodes (15): AutoStackDialog(), CaptionList(), addCaptionAtPlayhead(), canAddCaptionAt(), captionSlot(), fixOverlaps(), neighbourBounds(), overlappingIds() (+7 more)

### Community 64 - "SliderField.tsx"
Cohesion: 0.26
Nodes (7): clampShown(), NumberField(), NumberFieldProps, parseNumber(), fromShown(), shownDigits(), toShown()

### Community 65 - "screenColour.ts"
Cohesion: 0.43
Nodes (4): detectScreen(), hex(), Screen, screenFromPixels()

### Community 66 - "overlay_assets.py"
Cohesion: 0.29
Nodes (8): alpha_videos(), ff(), greenscreen(), logo(), make_all(), product(), star(), sticker()

### Community 67 - "front.test.ts"
Cohesion: 0.22
Nodes (10): at(), centre(), env, front, layer(), lineScene(), normal, scene() (+2 more)

### Community 71 - "check-lines-together-ui.mjs"
Cohesion: 0.29
Nodes (3): dlg, errors, [S, sample]

### Community 72 - "check-overlay-ui.mjs"
Cohesion: 0.33
Nodes (5): errors, fileInput, layer(), [S, starter, green, photo, bad], st()

### Community 73 - "overlayCore.ts"
Cohesion: 0.11
Nodes (20): ctx, FONTS_DIR, needsMask(), overlayFrames(), registerFonts(), registerSystemFonts(), ROOT, writeFrames() (+12 more)

### Community 80 - "check-group-lines-ui.mjs"
Cohesion: 0.33
Nodes (4): dlg, errors, [S, sample], texts

## Knowledge Gaps
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `playwright` connect `playwright` to `check-lines-together-ui.mjs`, `check-overlay-ui.mjs`, `overlayCore.ts`, `ref_node_fs`, `check-group-lines-ui.mjs`, `ref_node_path`, `Root Package Scripts`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `FriendlyError` (e.g. with `friendly_error_handler()` and `VideoMatter`) actually correct?**
  _`FriendlyError` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `textTemplates.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1064102564102564 - nodes in this community are weakly interconnected._
- **Why does `useEditor` connect `editorStore.ts` to `LayerProps.tsx`, `Timeline.tsx`, `Editor.tsx`, `Editor Left Panel`, `projectOps.ts`, `types.ts`, `Project`, `storyLooks.ts`, `PropertiesPanel.tsx`, `StoryPanels.tsx`, `Layer Properties Panel`, `premiumPresets.ts`, `stackStyle.ts`, `fonts.ts`, `CaptionsPanel.tsx`, `premium.ts`, `LineAnimTab.tsx`, `layerOps.ts`, `parseCaptions.ts`, `stackOps.ts`, `BehindPersonPanel.tsx`, `itemFx.ts`, `CaptionOverlay.tsx`, `PremiumEditor.tsx`, `emptyProject`, `beatOps.ts`, `addCaptionAtPlayhead`?**
  _High betweenness centrality (0.022) - this node is a cross-community bridge._
- **Should `ass_builder.py` be split into smaller, more focused modules?**
  _Cohesion score 0.055633473585787754 - nodes in this community are weakly interconnected._
- **Why does `useProjectStore` connect `CaptionOverlay.tsx` to `LayerProps.tsx`, `Timeline.tsx`, `Editor.tsx`, `Editor Left Panel`, `projectOps.ts`, `types.ts`, `Project`, `storyLooks.ts`, `PropertiesPanel.tsx`, `StoryPanels.tsx`, `Layer Properties Panel`, `premiumPresets.ts`, `stackStyle.ts`, `CaptionsPanel.tsx`, `premium.ts`, `LineAnimTab.tsx`, `layerOps.ts`, `parseCaptions.ts`, `stackOps.ts`, `BehindPersonPanel.tsx`, `itemFx.ts`, `editorStore.ts`, `PremiumEditor.tsx`, `emptyProject`, `beatOps.ts`, `addCaptionAtPlayhead`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Should `api.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09393939393939393 - nodes in this community are weakly interconnected._