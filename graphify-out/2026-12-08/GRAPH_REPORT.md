# Graph Report - bc  (2026-12-08)

## Corpus Check
- 230 files · ~203,601 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 6 file(s) not represented in the graph (top: (none) 4, .kiro 1, .css 1)

## Summary
- 2498 nodes · 8099 edges · 90 communities (78 shown, 12 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 150 edges (avg confidence: 0.89)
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
- types.ts
- storytelling.py
- projectStore.ts
- Font Download Scripts
- ffmpeg_service.py
- export.py
- Timeline.tsx
- test_cutout.py
- FriendlyError
- Editor.tsx
- Editor Left Panel
- projectOps.ts
- editorActions.ts
- Project
- storyLooks.ts
- Premium Properties Editor
- Frontend Dev Dependencies
- StoryPanels.tsx
- Layer Properties Panel
- premiumPresets.ts
- overlayCore.ts
- Canvas Caption Renderer
- compositor.ts
- fonts.ts
- playwright
- captionAnim.ts
- TypeScript Config
- Root Package Scripts
- CaptionsPanel.tsx
- services/fonts.py
- premium.ts
- LineAnimTab.tsx
- Video Frame Composition
- stack.test.ts
- main.py
- layerOps.ts
- caption_anim.py
- parseCaptions.ts
- stackOps.ts
- ref_node_child_process
- speech_timing.py
- BehindPersonPanel.tsx
- itemFx.ts
- CaptionOverlay.tsx
- stack.ts
- story.test.ts
- editorStore.ts
- grade.ts
- test_google_timing.py
- PremiumEditor.tsx
- premiumLines.test.ts
- word_align.py
- Caption
- premiumStack.test.ts
- emptyProject
- frame.test.ts
- beatOps.ts
- addCaptionAtPlayhead
- test_ass.py
- Project
- overlay_assets.py
- front.test.ts
- models.py
- reframe.ts
- numberPop.test.ts
- check-lines-together-ui.mjs
- check-overlay-ui.mjs
- snapshot.test.ts
- scripts
- check-overlay-parity.mjs
- run-all.sh
- docker-start.sh
- lineAcross.test.ts
- check-background-ui.mjs
- check-group-lines-ui.mjs
- check-ramp-ui.mjs
- check-background-more.mjs
- check-caption-group-ui.mjs
- check-clean-ui.mjs
- check-looks-ui.mjs
- check-reframe-ui.mjs
- check-voice-clean-ui.mjs
- check-beats-ui.mjs
- check-behind-ui.mjs

## God Nodes (most connected - your core abstractions)
1. `useEditor` - 107 edges
2. `useProjectStore` - 107 edges
3. `Project` - 54 edges
4. `react` - 53 edges
5. `FriendlyError` - 49 edges
6. `useSettings` - 48 edges
7. `Job` - 42 edges
8. `Timeline()` - 42 edges
9. `vitest` - 39 edges
10. `uid()` - 32 edges

## Surprising Connections (you probably didn't know these)
- `ink()` --calls--> `drawStack()`  [EXTRACTED]
  render/story.test.ts → shared/stack.ts
- `inkWidth()` --calls--> `drawStack()`  [EXTRACTED]
  render/style-review.ts → shared/stack.ts
- `measure()` --calls--> `layoutLine()`  [EXTRACTED]
  render/premiumStack.test.ts → shared/stack.ts
- `LayerProps()` --calls--> `templateDef()`  [EXTRACTED]
  frontend/src/components/LayerProps.tsx → shared/textTemplates.ts
- `TemplateFields()` --calls--> `templateDef()`  [EXTRACTED]
  frontend/src/components/LayerProps.tsx → shared/textTemplates.ts

## Import Cycles
- None detected.

## Communities (90 total, 12 thin omitted)

### Community 0 - "textTemplates.ts"
Cohesion: 0.19
Nodes (25): drawTransition(), easeInOutCubic(), easeOutCubic(), grainTile(), layerTransition(), rand(), familyFor(), bignum() (+17 more)

### Community 1 - "ass_builder.py"
Cohesion: 0.14
Nodes (16): ass_color(), ass_time(), build_srt(), _escape(), _glow_lines(), _glow_tags(), _outline(), ref_width() (+8 more)

### Community 2 - "api.ts"
Cohesion: 0.06
Nodes (75): EPHEMERAL_TEXT, EphemeralBanner(), EphemeralNotice(), isEphemeral(), Logo(), addGoogleKey(), ApiError, backupProject() (+67 more)

### Community 3 - "timing.py"
Cohesion: 0.15
Nodes (15): JobCancelled, Project, align(), AlignBlock, AlignReq, estimate(), EstimateReq, google() (+7 more)

### Community 4 - "types.ts"
Cohesion: 0.04
Nodes (72): setProp(), photo, toggleKeyframe(), main, MOVES, NEW, photo, proj (+64 more)

### Community 5 - "storytelling.py"
Cohesion: 0.07
Nodes (37): add_google_key(), _add_key(), broll_suggest(), env_google_keys(), _env_stock_keys(), _file_stock_keys(), _google_data(), google_settings() (+29 more)

### Community 6 - "projectStore.ts"
Cohesion: 0.27
Nodes (6): clampCaption(), cap(), load(), ProjectState, redo(), withFixedWords()

### Community 7 - "Font Download Scripts"
Cohesion: 0.08
Nodes (12): renamed(), build_project(), main(), main_video(), upload(), wait(), ff(), main() (+4 more)

### Community 8 - "ffmpeg_service.py"
Cohesion: 0.04
Nodes (52): atempo_chain(), _audio_out(), detect_speech_regions_ffmpeg(), duck_db_expr(), duck_expr(), escape_filter_path(), extract_audio(), fade_filters() (+44 more)

### Community 9 - "export.py"
Cohesion: 0.06
Nodes (38): create_job(), Job, run_job(), ExportRequest, duck_segments(), export(), _export(), finish() (+30 more)

### Community 10 - "Timeline.tsx"
Cohesion: 0.07
Nodes (54): COLORS, Drag, label(), LayerRow(), LayerTrackHead(), MainTransitions(), NewOverlayZone(), NONE (+46 more)

### Community 11 - "test_cutout.py"
Cohesion: 0.15
Nodes (11): rvm_ratio(), alpha_at(), clip(), left_half(), test_cut_out_keeps_full_size_frame_rate_and_alpha(), test_cutout_route(), test_detailed_works_at_a_higher_internal_size(), test_every_second_frame_runs_model_half_as_often() (+3 more)

### Community 12 - "FriendlyError"
Cohesion: 0.05
Nodes (47): FriendlyError, compose_job(), _media_file(), cutout(), work(), CutoutRequest, _derived(), describe() (+39 more)

### Community 13 - "Editor.tsx"
Cohesion: 0.12
Nodes (24): FindReplaceDialog(), Group, KEYS, ShortcutsDialog(), ProjectName(), TopBar(), Check(), Dialog() (+16 more)

### Community 14 - "Editor Left Panel"
Cohesion: 0.09
Nodes (47): captionTextStyle(), AutoStackDialog(), EFFECT_VIEWS, GROUP_OF, IconC, LeftPanel(), MEDIA_VIEWS, QuickSettings() (+39 more)

### Community 15 - "projectOps.ts"
Cohesion: 0.11
Nodes (26): ADD_CAPTION_BLOCKED, bump(), CAPTION_GAP, countMatches(), escapeRe(), findRegex(), FIT_FADE_OUT, fixCaptionWords() (+18 more)

### Community 16 - "editorActions.ts"
Cohesion: 0.12
Nodes (34): pollJob(), addImportedMedia(), addMusic(), deleteKey(), deleteSelection(), ed(), importFiles(), ImportTarget (+26 more)

### Community 17 - "Project"
Cohesion: 0.13
Nodes (40): boxOf(), CropSide, LayerHandles(), NONE, Apply, applyMove(), applyZoom(), clipOverflow() (+32 more)

### Community 18 - "storyLooks.ts"
Cohesion: 0.08
Nodes (56): LookTile(), SAMPLE, sampleLines(), StackLooks(), distributeWords(), BACKDROPS, pickBackdrop(), tileCrop() (+48 more)

### Community 19 - "Premium Properties Editor"
Cohesion: 0.10
Nodes (46): LineAnimTab(), Pick(), Range(), SplitToLinesCard(), Row(), AnimationTab(), AnimGrid(), AnimTile() (+38 more)

### Community 20 - "Frontend Dev Dependencies"
Cohesion: 0.07
Nodes (38): dependencies, idb-keyval@^6.3.0, react@^19.3.1, react-dom@^19.3.1, react-resizable-panels@^4.27.0, react-router-dom@^7.18.7, zundo@^2.3.0, zustand@^5.1.0 (+30 more)

### Community 21 - "StoryPanels.tsx"
Cohesion: 0.12
Nodes (40): addTemplate(), addTemplatePreset(), AppliedBadge(), applyEffect(), applyTransition(), autoSfx(), brandData(), BrollPanel() (+32 more)

### Community 22 - "Layer Properties Panel"
Cohesion: 0.17
Nodes (33): AppliedFx(), setEffect(), update(), DELETE_LABEL, EffectsFields(), FIELD_LABELS, LayerProps(), MainClipExtras() (+25 more)

### Community 23 - "premiumPresets.ts"
Cohesion: 0.22
Nodes (11): applyPack(), clearGrade(), isGrade(), Pack, PACKS, Fill, pop, PREMIUM_FONT_CHOICES (+3 more)

### Community 24 - "overlayCore.ts"
Cohesion: 0.27
Nodes (12): job, needsMask(), overlayFrames(), OverlayJob, writeFrames(), out, overlayFilter(), render() (+4 more)

### Community 25 - "Canvas Caption Renderer"
Cohesion: 0.17
Nodes (20): boxRect(), captionBounds(), caseOf(), clamp(), Ctx, drawCaption(), DrawOptions, easeOut() (+12 more)

### Community 26 - "compositor.ts"
Cohesion: 0.10
Nodes (36): pts(), BLEND, clipDrawer(), clipDuration(), clipFrame(), Ctx, drawAdjustLayer(), drawContain() (+28 more)

### Community 27 - "fonts.ts"
Cohesion: 0.13
Nodes (21): FontPicker(), byFamily, CAPTION_FONTS, cssFontFamily(), faceCss(), FONT_GROUPS, FontGroup, fontHasTamil() (+13 more)

### Community 28 - "playwright"
Cohesion: 0.14
Nodes (7): playwright, errors, errors, errors, [S, sample, photo], errors, [S, sample, photo]

### Community 29 - "captionAnim.ts"
Cohesion: 0.13
Nodes (22): DEFAULT_STYLE, STYLE_SECTIONS, animDurations(), AnimFrame, animOpacity(), animProgress(), AnimStyle, backOut() (+14 more)

### Community 30 - "TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+10 more)

### Community 31 - "Root Package Scripts"
Cohesion: 0.22
Nodes (9): description, devDependencies, concurrently@^9.0.0, playwright@1.55, name, private, type, version (+1 more)

### Community 32 - "CaptionsPanel.tsx"
Cohesion: 0.11
Nodes (46): addFrom(), afterAdd(), Block, BlockTimingDialog(), CAPTION_VIEWS, CaptionsPanel(), commitBlocks(), commitBlocksGoogle() (+38 more)

### Community 33 - "services/fonts.py"
Cohesion: 0.11
Nodes (11): delete_user_font(), list_system_fonts(), list_user_fonts(), system_font_file(), ass_fontsize(), _add_system_fonts(), _advances(), libass_ratio() (+3 more)

### Community 34 - "premium.ts"
Cohesion: 0.20
Nodes (17): CompositorCanvas(), makeCanvas(), PremiumCanvas(), isCanvasCaption(), loadPremiumFonts(), premiumBounds(), premiumFontsLoaded(), toRenderCaption() (+9 more)

### Community 35 - "LineAnimTab.tsx"
Cohesion: 0.10
Nodes (36): clampDur(), IN_CHIPS, MORE_IN, at(), m, applyAnimPreset(), applyLineAnimToAll(), LineAnimPatch (+28 more)

### Community 36 - "Video Frame Composition"
Cohesion: 0.11
Nodes (15): SourcePool, AnyCanvas, composeFrames(), ComposeJob, decodeSize(), VideoDecoder, registerFonts(), env (+7 more)

### Community 37 - "stack.test.ts"
Cohesion: 0.18
Nodes (11): @napi-rs/canvas, dependencies, @napi-rs/canvas@^1.2.1, name, private, scripts, samples, style-review (+3 more)

### Community 38 - "main.py"
Cohesion: 0.08
Nodes (10): get_job(), friendly_error_handler(), spa(), _family_and_weight(), upload_font(), check(), job_cancel(), job_status() (+2 more)

### Community 39 - "layerOps.ts"
Cohesion: 0.11
Nodes (49): Anim, ed(), LayoutIcon(), LayoutsPanel(), loadAnim(), Picking, targetMediaLayer(), toast() (+41 more)

### Community 40 - "caption_anim.py"
Cohesion: 0.15
Nodes (18): _anim_tags(), alpha(), fmt(), _ms(), anim_durations(), anim_frame(), anim_opacity(), anim_progress() (+10 more)

### Community 41 - "parseCaptions.ts"
Cohesion: 0.23
Nodes (21): blocks(), clean(), cleanBlockTimes(), isSrt(), isTimeBlocks(), isVtt(), normalise(), parseCaptions() (+13 more)

### Community 42 - "stackOps.ts"
Cohesion: 0.11
Nodes (47): LineHint(), LinePosition(), LinesTab(), NumberPopCard(), Range(), addLine(), applyLineStyleToAll(), applyStoryStack() (+39 more)

### Community 43 - "ref_node_child_process"
Cohesion: 0.14
Nodes (6): errors, [S, sample], errors, [S, sample], errors, [S, sample, photo]

### Community 46 - "speech_timing.py"
Cohesion: 0.12
Nodes (23): available(), probe(), align(), align_times(), best(), rate_cost(), _clip(), estimate() (+15 more)

### Community 47 - "BehindPersonPanel.tsx"
Cohesion: 0.17
Nodes (26): BackgroundPanel(), ed(), Pick, BehindPersonPanel(), captionsSpan(), cutoutMinutes(), cutRange(), defaultRange() (+18 more)

### Community 48 - "itemFx.ts"
Cohesion: 0.11
Nodes (34): Applied, appliedItems(), appliedKeysFor(), AppliedKind, copy(), effectName(), effectsOf(), effectsToAllClips() (+26 more)

### Community 49 - "CaptionOverlay.tsx"
Cohesion: 0.15
Nodes (26): CaptionBox(), CaptionOverlay(), Corner, DragMode, InlineEditor(), isCorner(), outlineShadow(), Box (+18 more)

### Community 50 - "stack.ts"
Cohesion: 0.07
Nodes (43): defaultMeasure(), ROOT, boxes, cap, ctx, cv, fams, lines (+35 more)

### Community 51 - "story.test.ts"
Cohesion: 0.06
Nodes (32): cap, ctx, fams, ink(), PHRASE, story, storyCaption(), TARGETS (+24 more)

### Community 52 - "editorStore.ts"
Cohesion: 0.07
Nodes (43): Box, BoxSelect(), dB(), DIMS, estimateMB(), ExportDialog(), run(), loudnessLine() (+35 more)

### Community 53 - "grade.ts"
Cohesion: 0.10
Nodes (38): CHANNELS, CurvesEditor(), Adjust, ADJUST_SLIDERS, adjustColour(), clamp01(), Filter, filterById() (+30 more)

### Community 54 - "test_google_timing.py"
Cohesion: 0.05
Nodes (43): build_body(), call_google(), chunk_audio(), _google_message(), key_ready(), KeyInvalid, KeyLimited, KeyPool (+35 more)

### Community 55 - "PremiumEditor.tsx"
Cohesion: 0.14
Nodes (21): EM, PremiumEditor(), Slider(), SOFT_SHADOW, TEXT_COLOURS, Toggle(), PremiumStyles(), sampleCaption() (+13 more)

### Community 56 - "premiumLines.test.ts"
Cohesion: 0.21
Nodes (14): CaptionTransform(), resize(), sizeOf(), clampShown(), NumberField(), NumberFieldProps, parseNumber(), captionPos() (+6 more)

### Community 57 - "word_align.py"
Cohesion: 0.13
Nodes (12): align_tokens(), sim(), _fix_spans(), normalise(), _proportional(), _put(), _settle_words(), similarity() (+4 more)

### Community 58 - "Caption"
Cohesion: 0.16
Nodes (12): Caption, caption_events(), font_px(), _geometry(), layout_lines(), _line_positions(), _round_rect(), _shapes() (+4 more)

### Community 59 - "premiumStack.test.ts"
Cohesion: 0.10
Nodes (16): ctx, cv, lines, mctx, measure(), mW, mY, pc (+8 more)

### Community 60 - "emptyProject"
Cohesion: 0.14
Nodes (15): defaultLineMode(), TimingDialog(), json(), project(), render(), stubApi(), stubbed, GoogleTiming (+7 more)

### Community 61 - "frame.test.ts"
Cohesion: 0.12
Nodes (17): BG, BLUE, checks, env, px(), rangedPx(), ranges, RED (+9 more)

### Community 62 - "beatOps.ts"
Cohesion: 0.25
Nodes (13): BeatSync(), EVERY, beatPunch(), beatTimes(), clearBeats(), decodeMono(), findBeats(), setBeatMarkers() (+5 more)

### Community 63 - "addCaptionAtPlayhead"
Cohesion: 0.21
Nodes (16): CaptionList(), CaptionListToolbar(), rematchCaptions(), addCaptionAtPlayhead(), canAddCaptionAt(), captionSlot(), fixOverlaps(), moveClipTo() (+8 more)

### Community 64 - "test_ass.py"
Cohesion: 0.34
Nodes (15): CaptionStyle, Word, build_ass(), build_txt(), cap(), test_alignment_moves_wrapped_lines(), test_box_style_and_left_align(), test_build_ass_positions_and_lines() (+7 more)

### Community 65 - "Project"
Cohesion: 0.17
Nodes (10): img, proj, vid, project, detectScreen(), hex(), Screen, screenFromPixels() (+2 more)

### Community 66 - "overlay_assets.py"
Cohesion: 0.29
Nodes (8): alpha_videos(), ff(), greenscreen(), logo(), make_all(), product(), star(), sticker()

### Community 67 - "front.test.ts"
Cohesion: 0.22
Nodes (11): at(), centre(), env, front, layer(), lineScene(), normal, scene() (+3 more)

### Community 68 - "models.py"
Cohesion: 0.23
Nodes (7): AudioClip, Clip, ExportAudio, ExportExtras, MediaItem, TrackFlags, Tracks

### Community 69 - "reframe.ts"
Cohesion: 0.27
Nodes (10): autoReframe(), fillScale(), Focus, ratioAspect(), reframeClips(), subjectCache, covers(), framedRect() (+2 more)

### Community 70 - "numberPop.test.ts"
Cohesion: 0.21
Nodes (10): cap(), cap(), measure(), storyProject(), premiumCap(), newCaption(), cap(), stacked() (+2 more)

### Community 71 - "check-lines-together-ui.mjs"
Cohesion: 0.29
Nodes (3): dlg, errors, [S, sample]

### Community 72 - "check-overlay-ui.mjs"
Cohesion: 0.33
Nodes (5): errors, fileInput, layer(), [S, starter, green, photo, bad], st()

### Community 73 - "snapshot.test.ts"
Cohesion: 0.18
Nodes (6): ctx, FONTS_DIR, manifest, outDir, RenderCaption, PREMIUM_PRESETS

### Community 74 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, build, dev, dev:api, dev:web, samples, setup, start (+1 more)

### Community 75 - "check-overlay-parity.mjs"
Cohesion: 0.29
Nodes (6): errors, LIMIT, project, [projectFile, exportFile, outDir, starter], results, TIMES

### Community 78 - "lineAcross.test.ts"
Cohesion: 0.47
Nodes (4): Cap, cap(), line(), proj()

### Community 80 - "check-group-lines-ui.mjs"
Cohesion: 0.33
Nodes (4): dlg, errors, [S, sample], texts

### Community 84 - "check-clean-ui.mjs"
Cohesion: 0.60
Nodes (4): errors, probe(), shot(), step()

### Community 85 - "check-looks-ui.mjs"
Cohesion: 0.40
Nodes (3): dlg, errors, [S, sample]

## Knowledge Gaps
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `playwright` connect `playwright` to `check-lines-together-ui.mjs`, `check-overlay-ui.mjs`, `snapshot.test.ts`, `ref_node_child_process`, `check-overlay-parity.mjs`, `check-background-ui.mjs`, `check-group-lines-ui.mjs`, `check-ramp-ui.mjs`, `check-background-more.mjs`, `check-caption-group-ui.mjs`, `check-clean-ui.mjs`, `check-looks-ui.mjs`, `check-reframe-ui.mjs`, `check-voice-clean-ui.mjs`, `check-beats-ui.mjs`, `check-behind-ui.mjs`, `story.test.ts`, `Root Package Scripts`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `FriendlyError` (e.g. with `friendly_error_handler()` and `VideoMatter`) actually correct?**
  _`FriendlyError` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `ass_builder.py` be split into smaller, more focused modules?**
  _Cohesion score 0.1383399209486166 - nodes in this community are weakly interconnected._
- **Why does `useEditor` connect `Editor Left Panel` to `projectStore.ts`, `Timeline.tsx`, `Editor.tsx`, `projectOps.ts`, `editorActions.ts`, `Project`, `storyLooks.ts`, `Premium Properties Editor`, `StoryPanels.tsx`, `Layer Properties Panel`, `fonts.ts`, `CaptionsPanel.tsx`, `premium.ts`, `LineAnimTab.tsx`, `layerOps.ts`, `stackOps.ts`, `BehindPersonPanel.tsx`, `itemFx.ts`, `CaptionOverlay.tsx`, `editorStore.ts`, `PremiumEditor.tsx`, `emptyProject`, `beatOps.ts`, `addCaptionAtPlayhead`, `reframe.ts`, `numberPop.test.ts`?**
  _High betweenness centrality (0.022) - this node is a cross-community bridge._
- **Should `api.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0576592082616179 - nodes in this community are weakly interconnected._
- **Why does `react` connect `editorStore.ts` to `api.ts`, `Timeline.tsx`, `Editor.tsx`, `Editor Left Panel`, `Project`, `storyLooks.ts`, `Premium Properties Editor`, `Frontend Dev Dependencies`, `StoryPanels.tsx`, `Layer Properties Panel`, `fonts.ts`, `CaptionsPanel.tsx`, `premium.ts`, `LineAnimTab.tsx`, `layerOps.ts`, `stackOps.ts`, `BehindPersonPanel.tsx`, `CaptionOverlay.tsx`, `grade.ts`, `PremiumEditor.tsx`, `premiumLines.test.ts`, `emptyProject`, `beatOps.ts`, `addCaptionAtPlayhead`?**
  _High betweenness centrality (0.020) - this node is a cross-community bridge._
- **Should `timing.py` be split into smaller, more focused modules?**
  _Cohesion score 0.14814814814814814 - nodes in this community are weakly interconnected._