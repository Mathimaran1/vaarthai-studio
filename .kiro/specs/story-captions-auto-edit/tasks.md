# Implementation Plan: Story captions + Auto edit (Phases 4–8)

## Overview

TypeScript (React frontend, `shared/`, `render/`) and Python (FastAPI backend). Tasks follow the phase order: finish Phase 4, then the Phase 5 foundations, the pure Auto edit pipeline, the UI, Phase 6 audio, the remaining Phase 7 tests and the Phase 8 check and report. Each phase ends with a checkpoint that runs only the related tests and appends at most 3 lines to `PROGRESS.md` (Req 16.2). No git commands are run in any task (Req 16.1).

Test commands used by the checkpoints:
- Frontend: `npx vitest run <files>` in `frontend/`
- Render: `npx vitest run <files>` in `render/`
- Backend: `.venv/bin/python -m pytest -q <files>` in `backend/`

Property-based tests use `fast-check` (frontend, 100 runs) and a seeded 100-case loop (backend). They are marked optional. The Req 14 tests are required.

## Tasks

### Phase 4: script format and timing (completion)

- [ ] 1. Finish Phase 4
  - [ ] 1.1 Add `shiftAll(caps, offset, videoEnd)` to `frontend/src/lib/projectOps.ts`
    - Pure; moves every caption start and end by `offset`, clamped to `[0, videoEnd]`, reusing the existing clamp rule
    - _Requirements: 3.2, 4.4_

  - [ ] 1.2 Add the Shift_Slider and the persistent estimated note to `CaptionsPanel.tsx`
    - Show both at the top of the Caption list while `project.captionTiming?.estimated` is true; note text "Timing is estimated, check it"
    - Slider range −1.0 to +1.0, step 0.05, value `captionTiming.shift`; keep caption times from pointerdown as `base`, call `update` with `shiftAll(base, v - baseShift, end)` inside `beginGesture()`/`endGesture()` so one drag is one undo step; keyboard changes are one step each
    - _Requirements: 2.8, 3.1, 3.2_

  - [ ] 1.3 Add range selection and the "Fine-tune a range with Tap to sync" button to `CaptionsPanel.tsx`
    - Click selects one caption; Shift+click extends `rangeIds` (time order); with ≥ 2 captions selected, the button opens the existing `TapSync` with `fineTune = rangeIds`
    - _Requirements: 3.3_

  - [ ] 1.4 Fix the `lay_out` clamp in `backend/services/speech_timing.py`
    - Final pass: clamp start and end to `[0, duration]`, then re-chain `start[i] = end[i-1]`; captions that cannot get the 0.05 s minimum get zero-length spans at `duration`
    - _Requirements: 2.5, 2.6, 2.7_

  - [ ] 1.5 Write the script and timing tests (Req 14.5)
    - `frontend/src/lib/parseCaptions.test.ts`: "##" parsing into section markers at the next caption start; SRT, VTT and plain text import; " / " and "|" become lines
    - `frontend/src/lib/captionTiming.test.ts`: Shift_Slider (one drag = one undo step, clamped to Video_End); Replace = one undo step and Cancel leaves the project unchanged; "Add caption at playhead" blocked at Video_End with the tooltip text, and project length unchanged when adding
    - _Requirements: 14.5, 1.2, 1.3, 1.4, 1.5, 3.2, 4.1, 4.2, 4.3, 4.5, 4.6_

  - [ ] 1.6 Write the synthetic-audio Timing_Estimator test in `backend/tests/test_speech_timing.py` (Req 14.6)
    - Build tone bursts with known gaps using FFmpeg (`sine` + `anullsrc` concat), with captions whose known boundaries sit in the gaps; call the estimator end to end; assert every estimated boundary is within 0.3 s of the known one and all times lie in `[0, duration]`
    - Add a case with many short captions near the end to cover the 1.4 clamp fix
    - _Requirements: 14.6, 2.2, 2.3, 2.6, 2.7_

  - [ ]* 1.7 Write property test for script parsing
    - Add `fast-check` to `frontend/package.json` devDependencies if missing
    - **Property 1: Script parse keeps lines, line parts and sections**
    - **Validates: Requirements 1.2, 1.3, 1.4**

  - [ ]* 1.8 Write property test for SRT/VTT round trip
    - **Property 2: SRT and VTT cue times round trip**
    - **Validates: Requirements 1.5**

  - [ ]* 1.9 Write property test for `lay_out` (seeded 100-case loop in pytest)
    - **Property 3: Estimated timing is back to back, clamped and proportional**
    - **Validates: Requirements 2.3, 2.4, 2.5, 2.6, 2.7**

  - [ ]* 1.10 Write property test for `shiftAll` and `clampCaption`
    - **Property 4: Shift and clamp keep captions inside the video**
    - **Validates: Requirements 3.2, 4.4**

- [ ] 2. Checkpoint: Phase 4
  - Run only `frontend/src/lib/parseCaptions.test.ts`, `frontend/src/lib/captionTiming.test.ts` and `backend/tests/test_speech_timing.py`; run `npx tsc -b` in `frontend/`
  - Append at most 3 lines for Phase 4 to `PROGRESS.md`
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 16.2_

### Phase 5: foundations

- [ ] 3. Data model and main-clip keyframes
  - [ ] 3.1 Create `frontend/src/lib/autoEdit/types.ts` and add the new item fields
    - `StepId`, `AutoEditInputs`, `Section`, `AutoEditFacts`, `StepReport`, `Check`, `AutoEditReport`, `AutoEditState`, `Recipe`
    - `frontend/src/types.ts` / `shared/layers.ts`: `autoEdit?: string` on Caption, Marker, AudioClip and layer Base; `Clip.keyframes?` (scale, panX, panY, blur) and `Clip.autoEdit?`; `AudioClip.duck?`; `Project.audio?` and `Project.autoEdit?`
    - _Requirements: 12.1, 7.1, 13.4_

  - [ ] 3.2 Mirror the new fields in `backend/models.py`
    - `Clip.keyframes`, `Clip.autoEdit`, `AudioClip.duck`, `Caption.autoEdit`, `Project.audio`, `Project.autoEdit`, `ExportAudio {normalize=True, cleanup=False}`, `ExportRequest.audio`
    - _Requirements: 12.1, 13.1, 13.7_

  - [ ] 3.3 Draw main-clip keyframes in `shared/compositor.ts`
    - `Scene.faceZone?`, `SceneClip.keyframes?`; in `clipDrawer` evaluate scale, panX, panY, blur with `valueAt` at `t - trackStart`, scale around the Face_Zone centre, and join blur into `effectFilter` scaled by `W / 1080`
    - Scale the light-leak effect by adjust-layer opacity in `drawAdjustLayer` if it does not already
    - _Requirements: 7.1, 7.2, 7.3, 7.5, 7.6_

  - [ ] 3.4 Route keyframed clips through the compositor in export and preview
    - `backend/routers/export.py`: `compose_job` passes `faceZone` and clip `keyframes`; `needs_compositor` returns true when any clip has keyframes
    - `frontend/src/components/Player.tsx`: use the compositor preview under the same rule
    - _Requirements: 7.3, 7.4_

  - [ ] 3.5 Carry keyframes through `splitClip` / `trimClip` in `frontend/src/lib/projectOps.ts`
    - Right part gets keyframes shifted by the split offset plus the interpolated value at the cut
    - _Requirements: 7.3, 7.4_

  - [ ]* 3.6 Write unit tests for main-clip keyframes
    - Compositor draws scale/blur at sampled times; split keeps the value at the cut on both sides
    - _Requirements: 7.1, 7.3_

- [ ] 4. Markers and Face_Zone
  - [ ] 4.1 Create `frontend/src/lib/markerOps.ts`
    - Pure `addMarker` (label "Marker N", kind 'user', clamped time), `renameMarker` (trimmed; empty → unchanged), `moveMarker` (clamped to `[0, timelineDuration]`), `deleteMarker`
    - _Requirements: 11.1, 11.2_

  - [ ]* 4.2 Write property test for marker operations
    - **Property 17: Marker operations**
    - **Validates: Requirements 11.1, 11.2**

  - [ ] 4.3 Add the M key to `frontend/src/pages/Editor.tsx`
    - Ignore when the target is `input`, `textarea`, `select` or `contenteditable`; otherwise `update(p => addMarker(p, time).project)`
    - _Requirements: 11.1, 11.3_

  - [ ] 4.4 Add marker rename, drag and delete to the ruler strip in `frontend/src/components/LayerRows.tsx`
    - Double-click opens an inline input (Enter = rename, Esc = cancel); pointer-drag moves inside `beginGesture`/`endGesture`; Delete/Backspace deletes a focused marker; keep right-click delete
    - _Requirements: 11.2, 11.3_

  - [ ]* 4.5 Write unit tests for marker undo and the M key
    - Each add, rename, drag and delete is one undo step; M is ignored in a text field
    - _Requirements: 11.1, 11.3_

  - [ ] 4.6 Create `frontend/src/lib/faceZone.ts`
    - `MIN_ZONE = 0.1`, `moveZone`, `resizeZone` (stay inside `[0,1]²`, w and h ≥ 0.1)
    - _Requirements: 7.7_

  - [ ]* 4.7 Write property test for face zone edits (`placement.test.ts`)
    - **Property 12: Face zone edits stay valid**
    - **Validates: Requirements 7.7**

  - [ ] 4.8 Create `frontend/src/components/FaceZoneOverlay.tsx` and mount it on the player
    - Dashed rectangle labelled "Face zone"; body drag moves, corner handles resize, one gesture = one undo step; shows `DEFAULT_FACE_ZONE` when unset and writes it on first drag
    - Add `editorStore.showFaceZone`; mount in `Player.tsx`, visible when the Summary_Panel is open or the toggle is on
    - _Requirements: 7.7_

- [ ] 5. Brand kit and Recipes
  - [ ] 5.1 Extend `frontend/src/store/settingsStore.ts` with the Brand_Kit and `userRecipes`
    - `BrandKit = Brand & {accent, fonts {lead, emphasis, tail}, disclaimer {text, on}, music | null}`; end-card text = `brand.cta`, stopwords = `settings.stopwords`
    - Persist version 3 with a migrate that fills defaults; `userRecipes: Recipe[]`, invalid stored recipes dropped on load with a toast
    - _Requirements: 10.2, 10.7_

  - [ ] 5.2 Add the "Brand kit" section to `frontend/src/pages/Settings.tsx`
    - Fields: accent colour, three caption fonts, channel handle, end-card text, disclaimer text with on/off switch, default music track (upload via `uploadMedia`) and volume (0.06–0.08), stopword list; no bundled music
    - _Requirements: 10.7, 16.5_

  - [ ] 5.3 Create the built-in Recipes in `recipes/`
    - `story-reel.json`, `talking-head-tips.json` (Story reel + `sectionCards` bignum 2.5 s), `clean-captions-only.json` (timing, clean captionStyle with `maxLines: 2`, `keywordColor: true`, checks)
    - _Requirements: 10.1, 10.3, 10.4, 10.6_

  - [ ] 5.4 Create `frontend/src/lib/autoEdit/recipes.ts`
    - Load built-ins with `import.meta.glob('../../../../recipes/*.json', {eager: true, import: 'default'})`; `parseRecipe` (kebab-case id, name, `version === 1`, known step keys only, numbers in range); `allRecipes(user)` built-in first; `stepOn(recipe, inputs, id)` (missing step = off; cutout, broll, music also need the wizard toggle)
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.6_

  - [ ]* 5.5 Write tests for recipes (`recipes.test.ts`)
    - Every file in `recipes/` parses
    - **Property 16: Recipe round trip**
    - **Validates: Requirements 10.1, 10.2**

- [ ] 6. Checkpoint: Phase 5 foundations
  - Run only the test files touched in tasks 3–5 (`markerOps.test.ts`, `placement.test.ts`, `recipes.test.ts`, compositor/projectOps tests) and `npx tsc -b` in `frontend/`; no `PROGRESS.md` entry yet (Phase 5 is logged at task 10)
  - Ensure all tests pass, ask the user if questions arise.

### Phase 5: Auto edit pipeline

- [ ] 7. Pure pipeline modules, backend support and gather
  - [ ] 7.1 Create `frontend/src/lib/autoEdit/sections.ts`
    - `SECTION` constants, `pauseAfter`, `isCandidate`, `detectSections` (window pick by longest pause, tie closest to prev + 11 then earliest, fallback rules), `sectionsFromMarkers` (names from marker labels), `moveBoundary(sections, k, t)` keeping neighbours ≥ 1 s
    - _Requirements: 6.2, 6.3, 6.4, 6.5, 10.5, 12.5_

  - [ ]* 7.2 Write property test for detected sections
    - **Property 6: Detected sections use only candidate boundaries and respect lengths**
    - **Validates: Requirements 6.3, 6.4, 6.5**

  - [ ]* 7.3 Write property test for marker sections
    - **Property 7: Section markers define the sections**
    - **Validates: Requirements 6.2, 10.5**

  - [ ]* 7.4 Write property test for boundary drags
    - **Property 19: Dragging a section boundary keeps sections valid**
    - **Validates: Requirements 12.5**

  - [ ] 7.5 Create `frontend/src/lib/autoEdit/motion.ts`
    - `MOTION` constants; `speakerKeyframes(sections, videoEnd, zone)`: push-in 1.00 → 1.08 per section, 0.6 s reframe (`r = min(0.6, (e - s)/3)`) with alternating panX, 0.3 s blur out/in at each boundary (14 px), all `easeInOut`; `toClipKeyframes(global, clip)`; `flashLayer(b1)` AdjustLayer light leak 0.5 s with opacity 0 → 1 → 0
    - _Requirements: 7.1, 7.2, 7.3, 7.5, 7.6_

  - [ ]* 7.6 Write property test for push-in values
    - **Property 9: Speaker push-in reaches its values at section edges**
    - **Validates: Requirements 7.1, 7.2, 7.5**

  - [ ]* 7.7 Write property test for motion continuity
    - **Property 10: Speaker motion has no instant jumps**
    - **Validates: Requirements 7.3**

  - [ ] 7.8 Add `templateBox` and the top end-card layout to `shared/textTemplates.ts`
    - Move template sizes into `layout*` helpers used by both draw and box; `endcard` gets `data.layout = 'top'` (handle + CTA in the top band) and `data.disclaimer` (small line under the CTA)
    - _Requirements: 7.8, 8.11, 8.12_

  - [ ] 7.9 Create `frontend/src/lib/autoEdit/placement.ts`
    - `Rect`, `SAFE_TOP`, `MARGIN`, `captionBox`, `textLayerBox` (via `templateBox`), `intersects`, `placeOutside`; `placeAll(project)`: cards in `SAFE_TOP` first, then captions blocked by Face_Zone + active cards, moved with `moveStack`; unplaceable items stay
    - _Requirements: 7.8, 8.10, 8.11_

  - [ ]* 7.10 Write property test for placement (`placement.test.ts`)
    - **Property 13: Text items stay outside the face zone**
    - **Validates: Requirements 7.8, 14.7**

  - [ ] 7.11 Create `frontend/src/lib/autoEdit/words.ts`
    - `sectionWord(section, caps, keywords, stopwords)`: ASCII-letter words ≥ 4 letters, not stopwords; keyword wins, else longest, ties to earliest
    - _Requirements: 8.6_

  - [ ] 7.12 Create `frontend/src/lib/autoEdit/strip.ts`
    - `stripAutoEdit(p)`: remove tagged captions, markers, layers, music clips; clear tagged clip keyframes, `audio.voiceGainDb` when `audio.autoEdit` is set, and `captionTiming` if captions were tagged; keep faceZone and user items
    - _Requirements: 12.3_

  - [ ] 7.13 Create `frontend/src/lib/autoEdit/checks.ts`
    - `autoEditChecks(p, sections, measure)` for captionSizes, textInFaceZone, captionPastEnd, timingEstimated, fewSections, each with a `select` or `time` target
    - _Requirements: 9.1, 9.2_

  - [ ]* 7.14 Write property test for checks (`build.test.ts`)
    - **Property 15: Checks match their conditions**
    - **Validates: Requirements 9.1, 9.2**

  - [ ] 7.15 Create `steps.ts` (`runStep`) and the core of `build.ts` (`buildAutoEdit`)
    - `runStep` reports skipped / done / failed with a friendly warning, keeping the previous ctx on throw; gather failures (`facts.failed[id]`) make the matching build step skipped with that warning
    - Build steps in order: strip, captions (parse `inputs.script`, tag with runId, `##` → section markers), timing (`facts.times`, `captionTiming = {estimated: true, shift: 0}`; spread-evenly fallback), sections (markers or detection; section markers), captionStyle (`applyLook('story')` with Brand_Kit fonts, accent, stopwords; or clean captions), motion + transitions, voice (`voiceGainDb = clamp(-16 - lufs, -12, 12)`), placement, checks
    - Deterministic: ids from `runId` + index, no `Math.random` / `Date.now`; main track clips and audio unchanged except keyframes
    - _Requirements: 5.7, 6.1, 6.2, 6.3, 6.6, 7.1, 7.4, 7.5, 7.6, 7.8, 8.3, 9.1, 10.3, 10.6, 10.8, 12.1_

  - [ ] 7.16 Add the optional steps to `build.ts`
    - music (Brand_Kit track 0 → Video_End repeated, volume clamped 0.06–0.08, `duck: true`; warning when no track), hook (`hook` template 0–2.5 s, Story splitter lines), endCard (`endcard` layout top, Video_End − 4 → Video_End, handle, cta, disclaimer when on), sectionCards (`bignum` per Section, number and marker name, after the hook for section 1), cutout (gradient overlay + cut-out layer for first/last 6 s ranges), broll (MediaLayer 2.5 s, 0.8 size, 0.2 s dissolve in/out, volume 0, ≥ 0.3 s from section ends; missing words noted)
    - _Requirements: 8.1, 8.2, 8.4, 8.6, 8.7, 8.8, 8.10, 8.11, 8.12, 10.4, 10.5, 10.8_

  - [ ] 7.17 Add `measure_loudness` and `POST /api/timing/analyze`
    - `backend/services/ffmpeg_service.py`: `measure_loudness(path)` (loudnorm `print_format=json` → I, TP, LRA, thresh, offset)
    - `backend/routers/timing.py`: build timeline audio once, run volumedetect + silencedetect with the Adaptive_Threshold, `measure_loudness`, and `lay_out` when `texts` is given; return `{segments, silences, noiseDb, duration, lufs, times?}`; keep `/estimate`
    - _Requirements: 6.1, 8.3, 2.2, 2.3_

  - [ ] 7.18 Add `cutout_edge_check` to `backend/services/anim.py`
    - 8 evenly spaced alpha frames; fail on mean person area < 3% ("no person found") or > 92% ("background not removed"), or semi-transparent pixels > 12% of the person area ("rough edges"); add `edge: {ok, reason}` to the cut-out job result; no new models
    - _Requirements: 8.5, 16.4_

  - [ ]* 7.19 Write unit tests for the edge check in `backend/tests/test_cutout.py`
    - Synthetic alpha frames: empty, full, rough-edged, good
    - _Requirements: 8.5_

  - [ ] 7.20 Create `frontend/src/lib/autoEdit/gather.ts` with real `Deps`
    - Async `runStep` wrapper; analyze (`/api/timing/analyze`), stockStatus / stockFind (reuse `/api/stock/search` + `/api/stock/import`, Pexels then Pixabay, video), cutout (`/api/media/{id}/cutout`, map `rembg_missing`, `rembg_model`, edge fail to named warnings), gradient PNG on a canvas uploaded through `uploadMedia`, `mediaExists` for the Brand_Kit music; `prev` reuses stock and cut-out results whose keys did not change; `onStep` reports each finished step
    - _Requirements: 5.6, 5.7, 8.2, 8.4, 8.5, 8.6, 8.8, 8.9, 16.4_

  - [ ] 7.21 Create `scripts/fixtures/sample-script.txt`
    - 12 caption lines without "##" headings (so section detection runs; tests add headings in a copy), at least one line with digits, sentence-ending punctuation on several lines
    - _Requirements: 15.4, 14.7_

  - [ ] 7.22 Write the Auto_Edit tests in `frontend/src/lib/autoEdit/build.test.ts` (Req 14.7)
    - Expected items for the Sample_Script (captions, section markers, keyframes, hook, end card, music when a track is set)
    - A failed step (mocked `Deps` that throw, and a build step forced to throw) does not stop the rest
    - Running twice (Run again with a new runId) does not duplicate items
    - Every text item stays outside the Face_Zone
    - _Requirements: 14.7, 5.7, 7.8, 12.1, 12.3_

  - [ ]* 7.23 Write property test for failing steps (`build.test.ts`)
    - **Property 5: A failed step does not stop the others**
    - **Validates: Requirements 5.6, 5.7, 8.2, 8.5, 8.9**

  - [ ]* 7.24 Write property test for the uncut main track (`motion.test.ts`)
    - **Property 11: Auto edit leaves the main track and audio uncut**
    - **Validates: Requirements 7.4**

  - [ ]* 7.25 Write property test for optional item shapes (`build.test.ts`)
    - **Property 14: Optional items have the specified shape**
    - **Validates: Requirements 8.1, 8.7, 8.10, 8.11, 8.12**

  - [ ]* 7.26 Write property test for Run again (`build.test.ts`)
    - **Property 18: Run again replaces and never stacks**
    - **Validates: Requirements 12.1, 12.3, 14.7**

- [ ] 8. Checkpoint: Auto edit pipeline
  - Run only `frontend/src/lib/autoEdit/*.test.ts`, `backend/tests/test_cutout.py`, `backend/tests/test_speech_timing.py` and `npx tsc -b`; no `PROGRESS.md` entry yet
  - Ensure all tests pass, ask the user if questions arise.

### Phase 5: Auto edit UI

- [ ] 9. Wizard, editor hand-off and Summary_Panel
  - [ ] 9.1 Create `frontend/src/lib/autoEdit/pending.ts`
    - `setPendingAutoEdit(projectId, result)` / `takePendingAutoEdit(projectId)` (in-memory)
    - _Requirements: 5.8, 12.2_

  - [ ] 9.2 Create `frontend/src/pages/AutoEdit.tsx`, route `/auto-edit` and the "Auto edit" Home card
    - Step 1 upload video (reuse `uploadMedia` + ready polling), step 2 paste or upload .txt/.srt/.vtt, one "Create" button (disabled until both exist)
    - "More options" `<details>` closed by default: recipe (default "Story reel", built-in + user), keywords, hook title, CTA (prefilled from Brand_Kit), cut-out (off), stock b-roll (off; disabled with "needs a stock key"), music bed (on); "Save as my recipe"
    - Progress_List: one row per StepId with spinner → ✓ / skipped / ⚠ and warnings; on finish save the bare project, `setPendingAutoEdit`, navigate to `/editor/:id`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 10.2, 10.8_

  - [ ] 9.3 Apply the pending result in `frontend/src/pages/Editor.tsx`
    - After `load(bare)`, call `update(() => result.project)` once and open the Summary_Panel tab
    - _Requirements: 5.8, 12.1, 12.2_

  - [ ] 9.4 Create `frontend/src/components/SummaryPanel.tsx` and its left-panel tab "Auto edit"
    - Done / Skipped lists with warnings, Sections strip with draggable boundary handles (preview line during drag; on pointerup one `update` with `buildAutoEdit(strip(p), …, sectionsOverride)`), live clickable checks (`select` / `seek`), "Run again" (gather with `prev`, one `update`, button note "Replaces the auto edit (your own items stay)"), "Show face zone"
    - In `LayerRows.tsx`, dragging an Auto edit `kind:'section'` marker rebuilds the same way
    - _Requirements: 9.2, 12.3, 12.4, 12.5, 12.6_

  - [ ] 9.5 Write the one-undo and Run again store test in `build.test.ts` (Req 14.7)
    - Load a bare project, apply the result with one `update`, one `undo()` gives the bare project; Run again through the store leaves no duplicate items
    - _Requirements: 14.7, 12.2, 12.3_

- [ ] 10. Checkpoint: Phase 5
  - Run only `frontend/src/lib/autoEdit/*.test.ts`, `frontend/src/lib/markerOps.test.ts` and `npx tsc -b`
  - Append at most 3 lines for Phase 5 to `PROGRESS.md`
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 16.2_

### Phase 6: audio finishing at export

- [ ] 11. Ducking, loudness and voice cleanup
  - [ ] 11.1 Create `shared/audioDuck.ts` with `duckGainDb(t, segs, depth=-12, attack=0.2, release=0.4)`
    - _Requirements: 13.5, 13.6_

  - [ ]* 11.2 Write property test for duck gain (`shared/audioDuck.test.ts`, run by frontend vitest)
    - **Property 20: Duck gain follows the voice**
    - **Validates: Requirements 13.5, 13.6**

  - [ ] 11.3 Add `voice_chain` and `duck_expr` to `backend/services/ffmpeg_service.py` and use them in `render_export` and `render_composite`
    - Voice: `volume=GdB` from `project.audio.voiceGainDb`, plus `highpass=f=80,afftdn=nr=10:nf=-50` when cleanup is on
    - Duck: merge segments closer than attack + release (and with a 1 s gap until ≤ 300), same math as `duckGainDb`, applied with `volume=...:eval=frame` on ducked music; empty segments → 0 dB
    - _Requirements: 8.3, 13.5, 13.8, 16.3_

  - [ ] 11.4 Add `loudnorm_two_pass` to `ffmpeg_service.py`
    - Render audio as `pcm_s16le` into `_mix.mkv`; pass 1 measures (reuse `measure_loudness`) = `before`; pass 2 applies I = −14, TP = −1, LRA = 11 with measured values, `linear=true`, `aresample=48000`, `-c:v copy -c:a aac -b:a 192k`; measure the output = `after`; on missing pass-1 JSON finish without normalisation with the warning "Loudness not normalised: could not measure"
    - _Requirements: 13.2, 13.3, 16.3_

  - [ ] 11.5 Wire audio options in `backend/routers/export.py`
    - Pass `ExportRequest.audio`; when any music clip has `duck`, build the voice wav with `build_timeline_audio` and get Speech_Segments with `speech_timing.silences` + `speech_segments`; add `loudness {before, after}` to the export result
    - _Requirements: 13.2, 13.3, 13.5, 13.8_

  - [ ] 11.6 Add export audio options and the loudness result to `frontend/src/components/ExportDialog.tsx`
    - "Normalise loudness" (on), "Light voice cleanup" (off); result line like "Loudness −19.8 → −14.0 LUFS · peak −1.2 dBTP"
    - _Requirements: 13.1, 13.3, 13.7_

  - [ ] 11.7 Add the "Duck under voice" toggle for music clips in `frontend/src/components/PropertiesPanel.tsx`
    - _Requirements: 13.4_

  - [ ] 11.8 Add preview voice gain and ducking in `frontend/src/components/Player.tsx`
    - Main video element volume × `min(1, 10^(g/20))`; `MusicPlayers` multiplies ducked clips by `10^(duckGainDb(time)/20)` on the clock tick; when `project.audio.voiceSegments` is missing and a duck clip exists, call `/api/timing/analyze` once and store segments silently (no undo step)
    - _Requirements: 8.3, 13.6_

  - [ ] 11.9 Write the export audio tests in `backend/tests/test_export_audio.py` (Req 14.8)
    - `duck_expr` matches `duckGainDb` on sample points; synthetic voice bursts + music: ducked music RMS drops ≥ 10 dB during bursts; a sample export measures −14 ± 1 LUFS integrated and true peak ≤ −1 dBTP with `ebur128=peak=true`; loudnorm JSON parse
    - _Requirements: 14.8, 13.2, 13.5_

- [ ] 12. Checkpoint: Phase 6
  - Run only `shared/audioDuck.test.ts` (via frontend vitest), `backend/tests/test_export_audio.py` and `npx tsc -b`
  - Append at most 3 lines for Phase 6 to `PROGRESS.md`
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 16.2_

### Phase 7: remaining tests

- [ ] 13. Tests not covered inline (Req 14.1–14.4)
  - [ ] 13.1 Write the font tests (extend `frontend/src/lib/presets.test.ts` / fonts tests)
    - Three line fonts set independently; both Story looks render; system fonts listed only when present
    - _Requirements: 14.1_

  - [ ] 13.2 Write the renderer tests (extend `render/stack.test.ts`, `render/story.test.ts`)
    - Three lines at their own positions; blurred shadow; export output matches preview for a stacked caption; Story_Phrase line widths within 5% of 85 / 79 / 30 % of 1080
    - _Requirements: 14.2_

  - [ ] 13.3 Write the behaviour tests in `frontend/src/lib/storyLooks.test.ts`
    - One-by-one timing; instant replace; number pop only for captions with digits
    - _Requirements: 14.3_

  - [ ] 13.4 Write the auto-stack tests (extend `frontend/src/lib/stackOps.test.ts`)
    - At most 22 characters per line; single-word tail line allowed; emphasis scoring with the stopword list
    - _Requirements: 14.4, 6.6_

  - [ ]* 13.5 Write property test for auto-stack lines (`stackOps.test.ts`)
    - **Property 8: Auto-stack lines stay within 22 characters**
    - **Validates: Requirements 6.6, 14.4**

- [ ] 14. Checkpoint: Phase 7
  - Run only the files from task 13 (`presets.test.ts` / fonts tests, `storyLooks.test.ts`, `stackOps.test.ts` in `frontend/`; `stack.test.ts`, `story.test.ts` in `render/`)
  - Append at most 3 lines for Phase 7 to `PROGRESS.md`
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 16.2_

### Phase 8: final check and report

- [ ] 15. Scripted checks and report
  - [ ] 15.1 Create `render/style-review.ts`
    - Render the Story_Phrase on #93A491 at 1080x1920 with the Story look and the Story 3-families look into `docs/style-review/story-stack.png` and `docs/style-review/story-stack-3-families.png`; print each line's width as % of 1080
    - _Requirements: 15.2, 15.3_

  - [ ] 15.2 Create `scripts/check-autoedit.mjs` (Playwright, 1366x768, ≤ 6 screenshots into `docs/style-review/check/`; not `docs/screens/`, which CLAUDE.md marks as never read)
    - Duplicate the Deepavali project as "Deepavali copy" (fall back to `scripts/fixtures/sample-script.txt` when its caption lines are missing); run the Auto edit through the wizard
    - Check from the store: caption boxes in the top half, `lineTiming === 'onebyone'`, no `textInFaceZone` check, main-clip scale sampled at 30 fps changes ≤ 0.03 per frame, one `undo()` equals the bare project
    - Export at 1080p through the API and run `ffmpeg -i out.mp4 -af ebur128=peak=true -f null -`; print integrated LUFS, true peak, Sections and warnings
    - _Requirements: 15.1, 15.4, 15.5, 15.6_

  - [ ] 15.3 Run `render/style-review.ts` and `scripts/check-autoedit.mjs` and collect the results
    - Record line widths, LUFS and true peak, Sections, warnings (stock b-roll and music expected to be skipped), and the export path; note anything that failed and why
    - _Requirements: 15.3, 15.4, 15.5, 15.6, 15.8_

  - [ ] 15.4 Write the final report
    - Append at most 3 lines for Phase 8 to `PROGRESS.md`; give the user a short report per phase (built / skipped), measured widths, LUFS and true peak, Sections, warnings, the three paths, `cp docs/style-review/story-stack.png docs/style-review/story-stack-3-families.png <export.mp4> ~/Downloads/`, and anything not done with the reason
    - _Requirements: 15.7, 15.8, 15.9, 15.10, 16.2_

- [ ] 16. Final checkpoint
  - Run the full suite once (`npm test` at the repo root, per CLAUDE.md "run the full suite once, at the end") and `npx tsc -b` in `frontend/`; skip this task if the user wants related tests only
  - Show only failures
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional (property tests and extra unit tests); the Req 14 tests (1.5, 1.6, 7.22, 9.5, 11.9, 13.1–13.4) are required.
- The first property-test task that runs adds `fast-check` to `frontend/package.json` if it is not there yet.
- `measure_loudness` is created in 7.17 for the analyze endpoint and reused by 11.4.
- No git commands in any task (Req 16.1). No new AI models and no bundled music (Req 16.4, 16.5).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.4"] },
    { "id": 1, "tasks": ["1.2", "1.6", "1.7"] },
    { "id": 2, "tasks": ["1.3", "1.5", "1.9"] },
    { "id": 3, "tasks": ["1.8", "1.10"] },
    { "id": 4, "tasks": ["3.1", "4.1", "4.6", "5.3"] },
    { "id": 5, "tasks": ["3.2", "3.3", "3.5", "4.2", "4.3", "4.7", "5.1", "5.4"] },
    { "id": 6, "tasks": ["3.4", "4.4", "4.5", "5.2", "5.5"] },
    { "id": 7, "tasks": ["3.6", "4.8"] },
    { "id": 8, "tasks": ["7.1", "7.5", "7.8", "7.11", "7.12", "7.17", "7.18", "7.21"] },
    { "id": 9, "tasks": ["7.2", "7.6", "7.9", "7.13", "7.19", "7.20"] },
    { "id": 10, "tasks": ["7.3", "7.7", "7.10", "7.15"] },
    { "id": 11, "tasks": ["7.4", "7.14", "7.16"] },
    { "id": 12, "tasks": ["7.22", "7.24"] },
    { "id": 13, "tasks": ["7.23"] },
    { "id": 14, "tasks": ["7.25"] },
    { "id": 15, "tasks": ["7.26"] },
    { "id": 16, "tasks": ["9.1"] },
    { "id": 17, "tasks": ["9.2", "9.4"] },
    { "id": 18, "tasks": ["9.3"] },
    { "id": 19, "tasks": ["9.5"] },
    { "id": 20, "tasks": ["11.1", "11.3", "11.6", "11.7"] },
    { "id": 21, "tasks": ["11.2", "11.4", "11.8"] },
    { "id": 22, "tasks": ["11.5"] },
    { "id": 23, "tasks": ["11.9"] },
    { "id": 24, "tasks": ["13.1", "13.2", "13.3", "13.4"] },
    { "id": 25, "tasks": ["13.5"] },
    { "id": 26, "tasks": ["15.1", "15.2"] },
    { "id": 27, "tasks": ["15.3"] },
    { "id": 28, "tasks": ["15.4"] }
  ]
}
```
