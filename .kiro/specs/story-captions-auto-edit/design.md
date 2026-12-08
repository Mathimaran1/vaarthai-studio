# Design Document: Story captions + Auto edit (Phases 4–8)

## Overview

This design covers what is still missing for Requirements 1–16. It was checked against the code on disk; items that already exist are reused, not redesigned.

### What exists (verified)

| Area | Exists | Missing |
|---|---|---|
| Script import (Req 1) | `lib/parseCaptions.ts` (SRT, VTT, plain, `##` → `section`), `CaptionsPanel.commitCaptions` (captions + `kind:'section'` markers in one `update`) | nothing beyond tests |
| Timing (Req 2) | `TimingDialog` (Estimate default when a video exists), `estimateTiming` → `routers/timing.py` → `services/speech_timing.py` (adaptive threshold, segments, weights, back-to-back layout), toast "Timing is estimated, check it" | `lay_out` can return a start past `duration` when many short captions are pushed to the end (Req 2.6/2.7 edge case); a persistent "estimated" note in the Caption list |
| Shift / fine-tune (Req 3) | `project.captionTiming {estimated, shift}`, `TapSync` with a `fineTune` prop, `shiftCaption` in `projectOps.ts` | the Shift_Slider UI, range selection in the Caption list, and the "Fine-tune a range with Tap to sync" entry button |
| Replace / clamp (Req 4) | `replaceDialog.ts`, `ReplaceDialog`, `clampCaption` in `withFixedWords`, `ADD_CAPTION_BLOCKED` + `canAddCaptionAt` | nothing beyond tests |
| Face zone (Req 7.7) | `FaceZone` type, `DEFAULT_FACE_ZONE {x:.2,y:.25,w:.6,h:.4}`, `project.faceZone`, used by `storyLooks.numberPopLine` | the draggable overlay and the "keep text outside" placement |
| Markers (Req 11) | `Marker {id,time,label,kind}`, ruler strip in `LayerRows.tsx` (click = jump, right-click = delete), snap targets in `Timeline.tsx` | M key, rename, drag, Delete as one undo step each |
| Brand (Req 10.7) | `settingsStore.brand {handle, subtitle, logo, logoUrl, cta}`, `settingsStore.stopwords` | accent, caption fonts, disclaimer + switch, default music + volume, Settings UI |
| Main clip motion (Req 7) | `Clip.effects`, `Clip.transitionIn`; keyframes exist only on layers (`shared/layers.ts` `Keyframe`, `valueAt`, `ease`) | keyframes on main-track clips, drawn by `shared/compositor.ts` |
| Stock / cut-out (Req 8) | `/api/stock/search`, `/api/stock/import`, `/api/settings/stock`, `/api/media/{id}/cutout` with `rembg_missing` / `rembg_model` errors | an edge check on the cut-out result (none exists in `anim.py`) |
| Audio (Req 13) | `render_export` / `render_composite` mix with `amix normalize=0`; `build_timeline_audio`; `speech_timing.silences` | loudnorm, ducking, voice cleanup, voice gain, loudness in the export result, preview ducking |
| Auto edit, recipes, summary (Req 5, 6, 9, 10, 12) | none | all |

### Approach

- The Auto edit runs in the frontend. It has two stages:
  1. **Gather** (async, I/O): upload, timing estimate, audio analysis, stock search/import, cut-out jobs. Each call is wrapped so a failure becomes a warning.
  2. **Build** (pure, deterministic): `buildAutoEdit(base, inputs, recipe, brand, facts, runId) → { project, report }`. No I/O, no `Math.random`, no `Date.now`. IDs come from `runId` and an index. Each sub-step is wrapped so a thrown error leaves the project unchanged for that step and adds a warning.
- Everything the Auto edit creates is tagged with `autoEdit: runId`. "Run again" strips tagged items, then builds again. The result is applied with one `update()` call, which is one undo step.
- Speaker motion uses new keyframes on the main-track clip (`Clip.keyframes`), drawn by the shared compositor, so preview equals export and the main track stays one uncut clip.
- Audio finishing stays inside `backend/services/ffmpeg_service.py` (Req 16.3).

### Decisions taken in this design

| # | Decision | Alternative | Reason |
|---|---|---|---|
| D1 | Speaker push-in, reframe and blur are keyframes on the main clip (`Clip.keyframes`) | A full-length synced speaker copy layer (used in Round 20c) | Keeps one decode, no sync drift, no duplicate audio; the main track stays uncut (Req 7.4) |
| D2 | Ducking = a gain envelope computed from voice activity (Adaptive_Threshold segments), applied with FFmpeg `volume` with `eval=frame` | `sidechaincompress` | Req 13.5 asks for a fixed 12 dB drop with 0.2 s attack and 0.4 s release. A compressor's drop depends on how far the voice is above the threshold, so it cannot give a fixed 12 dB. The envelope gives exactly −12 dB, and the preview can use the same envelope function |
| D3 | Text placement uses two vertical slots outside the Face_Zone: Top slot (Safe_Zone_Top) and Bottom slot | Free 2D packing | Simple, predictable, testable; matches "Story captions at the top" |
| D4 | Property tests use `fast-check` (new frontend devDependency) with 100 runs; backend properties use a seeded random loop in pytest (no new Python dependency) | Hypothesis | `fast-check` is small and test-only; the backend rule is "no new heavy dependencies" |
| D5 | User_Recipes are stored in `settingsStore` (localStorage), like `myLayouts` | IndexedDB | Recipes are small JSON; matches the existing pattern |
| D6 | The cut-out background is a gradient PNG drawn on a canvas in the frontend and uploaded through `uploadMedia` | An adjustment layer with tint + blur | Gives the "soft tinted gradient" exactly; no backend change |
| D7 | The Wizard builds the result, saves the bare project (video only), and hands the result to the Editor, which applies it with one `update()` after `load()` | Saving the result directly | `load()` clears history; applying after load makes one Undo go back to the bare video (Req 12.2) |

## Architecture

```mermaid
flowchart LR
  subgraph Home
    W[AutoEdit page<br/>pages/AutoEdit.tsx] --> G[gather()<br/>lib/autoEdit/gather.ts]
    G -->|facts| B[buildAutoEdit()<br/>lib/autoEdit/build.ts<br/>pure]
  end
  G -- HTTP --> T[/api/timing/analyze<br/>/api/timing/estimate/]
  G -- HTTP --> S[/api/stock/search + import/]
  G -- HTTP --> C[/api/media/:id/cutout/]
  G -- HTTP --> U[/api/media/upload/]
  B -->|project + report| P[pending.ts<br/>setPendingAutoEdit]
  P --> E[Editor.tsx: load(bare) then update(result)]
  E --> SP[SummaryPanel.tsx]
  SP -->|Run again / drag boundary| B
  E --> X[ExportDialog] -- audio opts --> R[routers/export.py] --> F[ffmpeg_service.py<br/>voice chain, duck, loudnorm x2]
```

Module layout (new files in **bold**):

```
recipes/                                   **story-reel.json, talking-head-tips.json, clean-captions-only.json**
frontend/src/lib/autoEdit/                 **types.ts, recipes.ts, gather.ts, build.ts, sections.ts, motion.ts,
                                             placement.ts, checks.ts, strip.ts, words.ts, steps.ts**
frontend/src/lib/markerOps.ts              **add / rename / move / delete (pure)**
frontend/src/lib/faceZone.ts               **moveZone / resizeZone (pure)**
shared/audioDuck.ts                        **duckGainDb(t, segments) (pure, used by preview)**
frontend/src/pages/AutoEdit.tsx            **wizard + Progress_List**
frontend/src/components/SummaryPanel.tsx   **Summary_Panel**
frontend/src/components/FaceZoneOverlay.tsx **draggable rectangle on the player**
frontend/src/components/CaptionsPanel.tsx  (Shift_Slider, range select, fine-tune button, estimated note)
frontend/src/components/LayerRows.tsx      (marker rename / drag / delete)
frontend/src/pages/Editor.tsx              (M key, apply pending result)
frontend/src/pages/Settings.tsx            (Brand kit section)
frontend/src/store/settingsStore.ts        (Brand_Kit fields, userRecipes; persist version 3)
frontend/src/components/ExportDialog.tsx   (Normalise loudness, Voice cleanup, loudness result)
frontend/src/components/PropertiesPanel.tsx (music clip: Duck under voice)
frontend/src/components/Player.tsx         (voice gain + preview ducking in MusicPlayers)
shared/compositor.ts, shared/layers.ts     (main clip keyframes)
shared/textTemplates.ts                    (endcard 'top' layout + disclaimer; templateBox)
backend/models.py                          (Clip.keyframes, AudioClip.duck, Project.audio/autoEdit, ExportRequest.audio)
backend/routers/timing.py                  (POST /api/timing/analyze)
backend/routers/export.py                  (pass audio options, voice segments, needs_compositor)
backend/services/speech_timing.py          (lay_out clamp fix)
backend/services/ffmpeg_service.py         (measure_loudness, voice_chain, duck_expr, loudnorm_two_pass)
backend/services/anim.py                   (cutout_edge_check)
render/style-review.ts                     **Phase 8 style images + widths**
scripts/check-autoedit.mjs                 **Phase 8 browser check (≤ 6 screenshots, 1366x768)**
scripts/fixtures/sample-script.txt         **12-line Sample_Script**
```

## Components and Interfaces

### 1. Phase 4 completion (Req 1–4)

**Shift_Slider (Req 3.1, 3.2).** Shown at the top of the Caption list while `project.captionTiming?.estimated` is true, together with the note "Timing is estimated, check it" (Req 2.8). Range −1.0 to +1.0, step 0.05, value = `captionTiming.shift`.

```ts
// lib/projectOps.ts
/** Move every caption by `offset` s, clamped to [0, videoEnd]. Pure. */
export function shiftAll(caps: Caption[], offset: number, videoEnd: number): Caption[];
```

The slider keeps the caption times from pointerdown (`base`), so dragging back and forth inside one gesture is lossless. On each input it calls `update(p => ({...p, captions: shiftAll(base, v - baseShift, end), captionTiming: {...p.captionTiming, shift: v}}))` inside `beginGesture()`/`endGesture()`. One drag is one undo step. Keyboard changes are one step each.

**Fine-tune a range (Req 3.3).** The Caption list gets range selection: click selects one caption (as now), Shift+click extends a range (local state `rangeIds: string[]` in time order). With ≥ 2 captions in the range, the button "Fine-tune a range with Tap to sync" opens the existing `TapSync` with `fineTune = rangeIds`. `TapSync` already re-times only those ids.

**Timing estimator fix (Req 2.6, 2.7).** `lay_out` gets a final pass that clamps both start and end to `[0, duration]` and then re-chains `start[i] = end[i-1]`. When the captions cannot all get the 0.05 s minimum before `duration`, the last captions get zero-length spans at `duration` (the frontend `clampCaption` then keeps them inside the video). This keeps the invariant: no gaps, no overlaps, all times in range.

### 2. Auto edit data model (Req 5, 6, 12)

```ts
// lib/autoEdit/types.ts
export type StepId =
  | 'video' | 'captions' | 'timing' | 'analysis' | 'sections' | 'captionStyle' | 'motion'
  | 'transitions' | 'voice' | 'music' | 'hook' | 'endCard' | 'sectionCards' | 'cutout' | 'broll' | 'checks';

export type AutoEditInputs = {
  mediaId: string;
  script: string;              // raw pasted / uploaded text (kept for Run again)
  scriptFormat: 'plain' | 'srt' | 'vtt' | 'timestamped' | 'words';
  recipeId: string;            // default 'story-reel'
  keywords: string[];
  hookTitle: string;
  cta: string;                 // prefilled from Brand_Kit end-card text
  cutout: boolean;             // default false
  broll: boolean;              // default false
  music: boolean;              // default true
};

export type Section = { start: number; end: number; name?: string; word?: string };

export type AutoEditFacts = {
  times?: { start: number; end: number }[];     // from /api/timing/analyze when untimed
  segments: [number, number][];                 // Speech_Segments
  silences: [number, number][];
  lufs?: number;                                // integrated loudness of the voice
  stock: Record<string, { mediaId: string; duration: number } | null>; // per search word
  cutout?: { first?: string; last?: string; gradient?: string };      // media ids
  failed: Partial<Record<StepId, string>>;      // warnings from gather
};

export type StepReport = { id: StepId; label: string; status: 'done' | 'skipped' | 'failed'; warnings: string[] };
export type Check = {
  id: string;
  kind: 'captionSizes' | 'textInFaceZone' | 'captionPastEnd' | 'timingEstimated' | 'fewSections';
  text: string;
  target: { select?: Selection; time?: number };
};
export type AutoEditReport = { steps: StepReport[]; sections: Section[]; checks: Check[] };

/** Stored on the project so Run again and boundary drags can rebuild without new I/O. */
export type AutoEditState = {
  runId: string; inputs: AutoEditInputs; recipe: Recipe; facts: AutoEditFacts;
  sectionsOverride?: Section[]; report: AutoEditReport;
};
```

Project and item additions (`frontend/src/types.ts`, `shared/layers.ts`, mirrored in `backend/models.py`):

```ts
// Caption, Marker, AudioClip, layer Base:
autoEdit?: string;           // runId of the Auto edit that created the item
// Clip (main track):
keyframes?: Partial<Record<'scale' | 'panX' | 'panY' | 'blur', Keyframe[]>>; // t = seconds from clip trackStart
autoEdit?: string;           // set when keyframes were made by the Auto edit
// AudioClip:
duck?: boolean;              // "Duck under voice"
// Project:
audio?: { voiceGainDb?: number; voiceSegments?: [number, number][]; autoEdit?: string };
autoEdit?: AutoEditState;
```

### 3. Pipeline (Req 5.6, 5.7, 12.1–12.3)

```ts
// lib/autoEdit/gather.ts
export type Deps = {
  analyze(p: Project, texts?: string[]): Promise<Analysis>;      // POST /api/timing/analyze
  stockStatus(): Promise<{ pexels: boolean; pixabay: boolean }>;
  stockFind(word: string): Promise<{ mediaId: string; duration: number } | null>; // search + import first video
  cutout(mediaId: string, start: number, end: number): Promise<{ mediaId: string; edge: { ok: boolean; reason?: string } }>;
  uploadImage(blob: Blob, name: string): Promise<string>;      // gradient PNG
  mediaExists(id: string): Promise<boolean>;                    // Brand_Kit music check
};
export async function gather(base: Project, inputs: AutoEditInputs, recipe: Recipe, brand: BrandKit,
  deps: Deps, onStep: (r: StepReport) => void, prev?: AutoEditFacts): Promise<AutoEditFacts>;

// lib/autoEdit/build.ts (pure)
export function buildAutoEdit(base: Project, inputs: AutoEditInputs, recipe: Recipe, brand: BrandKit,
  facts: AutoEditFacts, runId: string, sectionsOverride?: Section[]): { project: Project; report: AutoEditReport };
```

Every step goes through one wrapper:

```ts
// lib/autoEdit/steps.ts
export function runStep<T>(ctx: BuildCtx, id: StepId, fn: (c: BuildCtx) => BuildCtx): BuildCtx {
  if (!stepOn(ctx.recipe, ctx.inputs, id)) return report(ctx, id, 'skipped');
  try { return report(fn(ctx), id, 'done'); }
  catch (e) { return report(ctx, id, 'failed', [`${LABEL[id]}: ${friendly(e)}`]); }
}
```

`gather` uses the async version of the same wrapper. A failed gather step records `facts.failed[id]`; the matching build step then reports `skipped` with that warning. `prev` lets Run again reuse stock and cut-out results whose keys (word, media id + range) did not change.

Build order (each a pure `BuildCtx → BuildCtx`):

1. `strip` previous result (§5).
2. `captions`: parse `inputs.script` with `parseCaptions`; make captions with `autoEdit: runId`; `##` lines become `kind:'section'` markers (same rule as `commitCaptions`).
3. `timing`: if untimed, use `facts.times`; set `captionTiming = {estimated: true, shift: 0}` (Req 6.1).
4. `sections` (§4), stored in the report; markers for detected sections get `kind:'section'`.
5. `captionStyle`: Story_Preset via the existing `applyLook(project, 'story', {keywords, stopwords})`, with Brand_Kit fonts and accent (Req 6.6, 10.8); or `cleanCaptions` for "Clean captions only".
6. `motion` + `transitions` on the main clip (§6).
7. `voice`: `audio.voiceGainDb = clamp(-16 - facts.lufs, -12, 12)` (Req 8.3).
8. `music`, `hook`, `endCard`, `sectionCards`, `cutout`, `broll` (§8).
9. `placement` of all text items outside the Face_Zone (§7).
10. `checks` (§9).

The Wizard then calls `setPendingAutoEdit(projectId, result)`. After `load(bare)` the Editor calls `update(() => result.project)` once and opens the Summary_Panel (Req 5.8, 12.2).

Run again (Summary_Panel): `gather(strip(current), state.inputs, …, prev = state.facts)` then `update(() => buildAutoEdit(…, newRunId).project)`. One update, so one undo step.

Boundary drag (Req 12.5): during the drag only a preview line moves. On pointerup the panel calls `update(p => buildAutoEdit(strip(p), …, state.facts, state.runId, newSections).project)`. No I/O, one undo step. The neighbouring sections keep at least 1 s.

### 4. Section detection (Req 6.2–6.5)

```ts
// lib/autoEdit/sections.ts (pure)
export const SECTION = { min: 6, targetMin: 8, targetMax: 14, pauseMin: 0.4, near: 0.25 };

/** Silence at a caption end: longest silence overlapping [end - near, end + near];
 *  if there are no silences, the gap to the next caption. */
export function pauseAfter(caps: Caption[], i: number, silences: [number, number][]): number;

export function isCandidate(caps: Caption[], i: number, silences: [number, number][]): boolean {
  return /[.?!]["')\]]*\s*$/.test(caps[i].text) || pauseAfter(caps, i, silences) >= SECTION.pauseMin;
}

export function detectSections(caps: Caption[], silences: [number, number][], end: number): Section[];
export function sectionsFromMarkers(markers: Marker[], end: number): Section[];
```

`detectSections` (captions sorted, `end` = Video_End):

```
bounds = [0]; prev = 0
cands = [ (t = caps[i].end, pause = pauseAfter(i)) for i in 0..n-2 if isCandidate(i) ]
loop:
  if end - prev <= targetMax: break
  ok  = cands with t - prev >= min and end - t >= min
  win = ok with prev + targetMin <= t <= prev + targetMax
  pick = argmax(win, pause), tie → closest to prev + 11, then earliest
  if none: pick = first in ok with t > prev + targetMax      // window had no candidate
  if none: break                                             // no valid boundary left
  bounds.push(pick.t); prev = pick.t
bounds.push(end)
return pairs(bounds) as Section[]
```

`sectionsFromMarkers` uses the `kind:'section'` markers (sorted, inside `(0, end)`), always starts at 0 and ends at Video_End, and names each section with its marker label. A marker at the first caption names the first section.

### 5. Tagging and strip (Req 12.3)

```ts
// lib/autoEdit/strip.ts (pure)
export function stripAutoEdit(p: Project): Project; // removes every item with autoEdit set:
// captions, markers, layers, musicTrack clips; clears keyframes on clips with autoEdit;
// clears audio.voiceGainDb when audio.autoEdit is set; clears captionTiming if captions were tagged;
// keeps faceZone, user items and project.autoEdit (replaced by the next build).
```

Captions created by the Auto edit are tagged, so captions the user added by hand survive Run again. Caption edits the user made to tagged captions are rebuilt from the script; the Run again button says "Replaces the auto edit (your own items stay)".

### 6. Speaker motion, blur and flash (Req 7.1–7.6)

```ts
// lib/autoEdit/motion.ts (pure)
export const MOTION = { from: 1.0, to: 1.08, reframe: 0.6, blur: 0.3, blurPx: 14, flash: 0.5 };
export function speakerKeyframes(sections: Section[], videoEnd: number, zone: FaceZone): ClipKeyframes; // timeline time
export function toClipKeyframes(global: ClipKeyframes, clip: Clip): Clip['keyframes'];            // per clip, t from trackStart
```

For section `i = [s, e]` (`r = min(0.6, (e - s) / 3)`):

- i = 0: `scale` (s, 1.00, easeInOut) → (e, 1.08).
- i > 0: reframe (s, 1.08, easeInOut) → (s + r, 1.00, easeInOut) → (e, 1.08). `panX` goes to the alternating value `[0, -0.03, 0.03][i % 3]` in the same 0.6 s, so each section starts with a slightly different framing.
- Blur at each boundary b: `blur` (b − 0.3, 0, easeInOut) → (b, 14 px) → (b + 0.3, 0).

Every keyframe uses `easeInOut` (cubic), so there are no instant changes (Req 7.3). The compositor scales around the Face_Zone centre, so the face stays in place during the push-in.

Compositor change (`shared/compositor.ts`, `clipDrawer`):

```ts
const lt = t - c.trackStart;
const s = valueAt(c.keyframes?.scale, lt, 1), bx = valueAt(c.keyframes?.blur, lt, 0);
const px = valueAt(c.keyframes?.panX, lt, 0), py = valueAt(c.keyframes?.panY, lt, 0);
const o = scene.faceZone ? { x: (fz.x + fz.w / 2) * W, y: (fz.y + fz.h / 2) * H } : { x: W / 2, y: H / 2 };
ctx.translate(o.x + px * W * (s - 1) / 2, o.y + py * H * (s - 1) / 2); ctx.scale(s, s); ctx.translate(-o.x, -o.y);
// blur joins the existing effect filter: effectFilter(c.effects, bx * W / 1080)
```

`Scene` gets `faceZone?` and `SceneClip` gets `keyframes?`. `export.py compose_job` passes both. `needs_compositor` also returns true when a clip has keyframes, and the frontend preview uses the compositor under the same rule. `splitClip` / `trimClip` in `projectOps.ts` carry keyframes over: the right part gets keyframes shifted by the split offset, plus the interpolated value at the cut.

Light flash (Req 7.6): one `AdjustLayer` from b₁ − 0.15 to b₁ + 0.35 (b₁ = first boundary) with `effects: [{type: 'lightleak', amount: 0.6}]` and `opacity` keyframes 0 → 1 → 0 (easeInOut). If adjust-layer opacity does not scale the light-leak effect in the compositor, the task adds that scaling (one line in `drawAdjustLayer`).

### 7. Face zone and text placement (Req 7.7, 7.8)

**Overlay.** `FaceZoneOverlay.tsx` draws a dashed rectangle labelled "Face zone" over the player. It shows while the Summary_Panel is open or when "Show face zone" is on (`editorStore.showFaceZone`). Dragging the body moves it and the corner handles resize it. A drag is wrapped in `beginGesture`/`endGesture`, so it is one undo step. A project without `faceZone` shows `DEFAULT_FACE_ZONE`; the first drag writes it.

```ts
// lib/faceZone.ts (pure)
export const MIN_ZONE = 0.1;
export function moveZone(z: FaceZone, dx: number, dy: number): FaceZone;                 // stays inside [0,1]²
export function resizeZone(z: FaceZone, corner: Corner, dx: number, dy: number): FaceZone; // w,h ≥ MIN_ZONE, inside [0,1]²
```

**Placement.** All text items (captions with their lines and number pop, hook card, end card, section cards) get a box (0–1 frame units):

```ts
// lib/autoEdit/placement.ts (pure)
export type Rect = { x: number; y: number; w: number; h: number };
export const SAFE_TOP: Rect = { x: 0.06, y: 0.06, w: 0.88, h: 0.17 };   // Safe_Zone_Top (ends before 0.25)
export const MARGIN = 0.01;
export function captionBox(c: Caption, W: number, H: number, measure: (l: CaptionLine) => number): Rect; // union of line boxes
export function textLayerBox(l: TextLayer, W: number, H: number): Rect;  // from templateBox in shared/textTemplates.ts
export function intersects(a: Rect, b: Rect): boolean;
/** Nearest vertical position of `r` that avoids every blocked rect and stays inside the frame
 *  (top/bottom margin 0.04). Same rect if it is already clear. null if no position fits. */
export function placeOutside(r: Rect, blocked: Rect[]): Rect | null;
```

Rules:

- Cards are placed first: Hook_Card, section cards and End_Card sit in `SAFE_TOP` (Req 8.10, 8.11).
- Captions are placed next. Blocked = Face_Zone + every card box active at the same time. A Story caption keeps its top position when it is clear. Otherwise `placeOutside` moves it, which puts it below the card or below the face zone. Captions move with the existing `moveStack(c, 0, dy)`.
- When `placeOutside` returns null, the item stays where it is and the `textInFaceZone` check reports it.

`templateBox(l, W, H)` is added to `shared/textTemplates.ts`. Each template draw function already computes its sizes; they are moved into small `layout*` helpers that both draw and box use, so the box always matches the drawing. The `endcard` template gets `data.layout = 'top'` (transparent, handle + CTA in the top band) and `data.disclaimer` (small line under the CTA, Req 8.12).

### 8. Optional steps (Req 8)

- **Music (8.1, 8.2):** with `inputs.music` and `brand.music` set and `mediaExists(brand.music.id)` true, add AudioClips from 0 to Video_End (repeated back to back when the track is shorter), `volume = clamp(brand.music.volume, 0.06, 0.08)`, `duck: true`, `autoEdit: runId`. With no track: skipped, warning "Music bed skipped: no default music track in Brand kit".
- **Voice (8.3):** see build step 7. Export applies `volume=XdB` to the voice; the preview applies `min(1, 10^(g/20))` to the main video element.
- **Cut-out background (8.4, 8.5):** ranges `[0, min(6, d)]` and `[max(6, d − 6), d]` (one range when d ≤ 12 s overlaps; one range when d ≤ 6 s). For each range: a gradient overlay (brand accent at 35% → #111 vertical, blurred) on an overlay track, then the cut-out media layer above it (not `front`, so captions stay in front). `rembg_missing` → "Cut-out skipped: background removal is not installed"; `rembg_model` → "…model could not be downloaded"; edge check fail → "Cut-out skipped: edge check failed (reason)".
- **Edge check (new, `anim.py`):** `cutout_edge_check(alpha_frames) -> (ok, reason)` on 8 evenly spaced frames of the cut-out alpha. Fail when the mean person area is < 3% or > 92% of the frame ("no person found" / "background not removed"), or when semi-transparent pixels (alpha 16–239) are > 12% of the person area ("rough edges"). The cut-out job result gets `edge: {ok, reason}`.
- **Stock b-roll (8.6–8.9):** `stockStatus()` with no key → whole step skipped with "Stock b-roll skipped: add a Pexels or Pixabay key in Settings". Per Section, `sectionWord` (`words.ts`): words of the section's captions that are ASCII letters only, ≥ 4 letters and not stopwords. A keyword wins; otherwise the longest word, ties to the earliest. Search Pexels first, then Pixabay, type video. With a result: a MediaLayer, 2.5 s, 80% size centred (`transform.w = h = 0.8`), `transIn/transOut = {type:'dissolve', duration: 0.2}`, volume 0. It starts at the caption that holds the word, moved so it stays ≥ 0.3 s from both section ends. With no result: skip that Section silently and note it in the report (Req 8.8).
- **Hook card (8.10):** `hook` template from 0 to 2.5 s; the title is split into up to 3 lines with the Story splitter (`l1`, `l2` = emphasis, `l3`).
- **End card (8.11, 8.12):** `endcard` template, `layout: 'top'`, from Video_End − 4 to Video_End, `handle = brand.handle`, `cta = inputs.cta`, `disclaimer = brand.disclaimer.on ? brand.disclaimer.text : ''`.
- **Section cards ("Talking head tips", 10.4, 10.5):** `bignum` template per Section, 2.5 s from the section start (from 2.5 s for section 1 when a hook card exists), `number = String(i + 1)`, `label = section.name ?? ''`.

### 9. Checks (Req 9)

```ts
// lib/autoEdit/checks.ts (pure, also re-run live by the Summary_Panel)
export function autoEditChecks(p: Project, sections: Section[], measure: Measure): Check[];
```

| kind | condition | target |
|---|---|---|
| captionSizes | stacked captions: the size for a role (lead / emphasis / tail) differs between captions; simple captions: `style.size` differs | select the first caption that differs from the most common size |
| textInFaceZone | any text box intersects the Face_Zone | select the item |
| captionPastEnd | `c.end > videoEnd + 1e-3` or `c.start >= videoEnd` | select the caption |
| timingEstimated | `captionTiming?.estimated` | time 0 and open the Caption list |
| fewSections | `sections.length < 3` | time 0 |

Clicking a check calls `editor.select(target.select)` and/or `editor.seek(target.time)` (Req 9.2, 12.6).

### 10. Recipes (Req 10.1–10.6)

```jsonc
// recipes/story-reel.json
{
  "id": "story-reel", "name": "Story reel", "version": 1,
  "steps": {
    "timing": {}, "sections": { "min": 6, "targetMin": 8, "targetMax": 14 },
    "captionStyle": { "look": "story" },
    "motion": { "from": 1.0, "to": 1.08, "reframe": 0.6 },
    "transitions": { "blur": 0.3, "flash": true },
    "voice": { "targetLufs": -16 },
    "music": { "duck": true }, "hook": { "duration": 2.5 }, "endCard": { "duration": 4 },
    "cutout": { "seconds": 6 }, "broll": { "seconds": 2.5, "size": 0.8, "fade": 0.2 },
    "checks": {}
  }
}
```

- `talking-head-tips.json` = Story reel + `"sectionCards": { "template": "bignum", "duration": 2.5 }`.
- `clean-captions-only.json` = `{ "timing": {}, "captionStyle": { "look": "clean", "maxLines": 2, "keywordColor": true }, "checks": {} }`. Timing runs only when the captions have no times, because untimed captions cannot be shown.
- A step that is missing from `steps` is off. The `cutout`, `broll` and `music` steps also need their wizard toggle.

```ts
// lib/autoEdit/recipes.ts
const BUILTIN = import.meta.glob('../../../../recipes/*.json', { eager: true, import: 'default' });
export function parseRecipe(json: unknown): { ok: true; recipe: Recipe } | { ok: false; error: string };
export function allRecipes(user: Recipe[]): Recipe[]; // built-in first, then user
```

`parseRecipe` checks `id` (kebab-case), `name`, `version === 1`, known step keys only, and numbers in range (for example `0 < from ≤ to ≤ 1.5`). User_Recipes are saved from "More options" with "Save as my recipe" into `settingsStore.userRecipes` (Req 10.2). An invalid stored recipe is dropped on load with a toast.

### 11. Brand kit (Req 10.7, 10.8)

```ts
// settingsStore.ts (persist version 3; migrate fills the new fields)
export type BrandKit = Brand & {
  accent: string;                                         // default '#E02020'
  fonts: { lead: string | null; emphasis: string | null; tail: string | null }; // null = preset
  disclaimer: { text: string; on: boolean };
  music: { id: string; name: string; url: string; duration: number; volume: number } | null; // volume 0.06–0.08
};
// end-card text = existing brand.cta; stopword list = existing settings.stopwords
```

Settings page gets a "Brand kit" section with these fields. The music picker uploads an audio file through `uploadMedia` and stores the returned media item. The app ships no music (Req 16.5).

Mapping in the build: `accent` → Story emphasis line colour and the clean-captions keyword colour; `fonts` → line fonts of the Story_Preset roles; `handle` / `cta` / `disclaimer` → end card; `music` → music bed; `stopwords` → emphasis scoring and the stock word filter.

### 12. Markers (Req 11)

```ts
// lib/markerOps.ts (pure)
export function addMarker(p: Project, t: number): { project: Project; id: string }; // label "Marker N", kind 'user'
export function renameMarker(p: Project, id: string, label: string): Project;     // trimmed; empty → unchanged
export function moveMarker(p: Project, id: string, t: number): Project;           // clamped to [0, timelineDuration]
export function deleteMarker(p: Project, id: string): Project;
```

- **M key** in `Editor.tsx onKey`: ignored when the event target is an `input`, `textarea`, `select` or `contenteditable`. Calls `update(p => addMarker(p, time).project)`.
- **Ruler strip** (`LayerRows.tsx`): double-click opens a small inline input (Enter = rename, Esc = cancel). Pointer-drag moves the marker with `beginGesture` / `endGesture`. Right-click deletes (exists). Delete/Backspace deletes a focused marker. Each action is one `update` or one gesture, so one undo step.
- Moving a `kind:'section'` marker that belongs to an Auto edit run is the same as dragging that boundary in the Summary_Panel (it rebuilds).

### 13. Summary_Panel (Req 12.4–12.6)

`SummaryPanel.tsx` is a left-panel tab "Auto edit", shown when `project.autoEdit` exists and opened after the run. Content:

- **Done** / **Skipped** lists from `report.steps`, with warnings under each step.
- **Sections**: a strip with one row per Section (name or "Section N", times, stock word) and draggable boundary handles (§3).
- **Checks**: live `autoEditChecks(project, sections)`, each one clickable.
- Buttons: "Run again" and "Show face zone".

### 14. Wizard and Progress_List (Req 5)

`pages/AutoEdit.tsx`, route `/auto-edit`, opened from a Home card named "Auto edit".

1. "1. Upload your video": drop area plus file button; reuses `uploadMedia`, then waits until `ready` (the same polling as `Upload.tsx`).
2. "2. Paste or upload your captions": a textarea plus an Upload button for .txt / .srt / .vtt.
3. "Create": disabled until both inputs exist.
4. "More options" (`<details>`, closed by default): Recipe select (default "Story reel"; built-in + user), Keywords, Hook title, Call to action (prefilled from the Brand kit), "Cut-out background for first and last 6 s" (off), "Stock b-roll" (off; disabled with the note "needs a stock key" when `stockStatus` has no key), "Music bed" (on).

After Create the inputs collapse into the Progress_List. Each StepId row shows a spinner, then ✓ / skipped / ⚠ with its warnings. When the build finishes the page saves the bare project, calls `setPendingAutoEdit`, and navigates to `/editor/:id`.

### 15. Audio finishing at export (Req 13)

**API.** `ExportRequest.audio = { normalize: bool = True, cleanup: bool = False }`. Duck is per music clip (`AudioClip.duck`), toggled in the music clip Properties as "Duck under voice" (Req 13.4). The export result gets `loudness = { before: {I, TP, LRA}, after: {I, TP, LRA} }` when normalised.

**Graph** (both `render_export` and `render_composite`, through shared helpers in `ffmpeg_service.py`):

```
voice  = [main|ca] → [volume=GdB] → [highpass=f=80,afftdn=nr=10:nf=-50 if cleanup]  → [voice]
music  = each duck clip → … → amix → volume='pow(10,(DUCK)/20)':eval=frame         → [mduck]
mix    = [voice][mduck][other extras] amix normalize=0                               → [aout]
```

```python
def voice_chain(label: str, gain_db: float, cleanup: bool, out: str) -> str: ...
def duck_expr(segments: list[tuple[float, float]], depth_db=-12.0, attack=0.2, release=0.4) -> str:
    """FFmpeg expression of the duck gain in dB, same math as shared/audioDuck.ts duckGainDb.
    Segments closer than attack + release are merged first."""
def measure_loudness(path: Path) -> dict:            # loudnorm print_format=json pass → I, TP, LRA, thresh, offset
def loudnorm_two_pass(src: Path, dst: Path, job, on_progress) -> dict:  # returns {before, after}
```

- **Voice activity for ducking:** when any music clip has `duck`, the export job builds the voice wav with `build_timeline_audio` and gets Speech_Segments with `speech_timing.silences` + `speech_segments` (Adaptive_Threshold). These are the same segments `project.audio.voiceSegments` caches for the preview.
- **Two-pass loudnorm (Req 13.2):** with `normalize`, the render writes audio as `pcm_s16le` into `out_dir/_mix.mkv`. Pass 1: `loudnorm=I=-14:TP=-1:LRA=11:print_format=json` → measured values (= `before`). Pass 2: `loudnorm=I=-14:TP=-1:LRA=11:measured_I=…:measured_TP=…:measured_LRA=…:measured_thresh=…:offset=…:linear=true,aresample=48000`, `-c:v copy -c:a aac -b:a 192k` into the final mp4. A final `measure_loudness` on the output gives `after`. Without `normalize` the render writes the mp4 directly, as now.
- **Export_Dialog:** "Normalise loudness" (on), "Light voice cleanup" (off). The result line reads, for example, "Loudness −19.8 → −14.0 LUFS · peak −1.2 dBTP".

**Preview ducking (Req 13.6).** `shared/audioDuck.ts`:

```ts
export function duckGainDb(t: number, segs: [number, number][], depth = -12, attack = 0.2, release = 0.4): number {
  let g = 0;
  for (const [s, e] of segs) {
    const v = t < s || t > e + release ? 0 : t < s + attack ? (depth * (t - s)) / attack
            : t <= e ? depth : depth * (1 - (t - e) / release);
    g = Math.min(g, v);
  }
  return g;
}
```

`MusicPlayers` multiplies each ducked clip's volume by `10^(duckGainDb(time)/20)` on the clock tick (about 60 Hz; "approximate"). Segments come from `project.audio.voiceSegments`. When they are missing and a duck clip exists, the Player calls `/api/timing/analyze` once and stores them silently (no undo step, through the `patchMediaSilently`-style path).

**Analyze endpoint.** `POST /api/timing/analyze {project, texts?}` → `{segments, silences, noiseDb, duration, lufs, times?}`. It builds the timeline audio once, runs `volumedetect` + `silencedetect` (the Adaptive_Threshold), `measure_loudness`, and, when `texts` is given, `lay_out`. The existing `/estimate` stays for the Captions_Panel.

## Data Models

Backend mirror (`backend/models.py`), only new fields:

```python
class Clip(BaseModel):
    ...
    keyframes: Optional[dict] = None
    autoEdit: Optional[str] = None

class AudioClip(Clip):
    volume: float = 1.0
    duck: bool = False

class Caption(BaseModel):
    ...
    autoEdit: Optional[str] = None

class Project(BaseModel):
    ...
    audio: Optional[dict] = None       # {voiceGainDb, voiceSegments, autoEdit}
    autoEdit: Optional[dict] = None    # stored, not used by export

class ExportAudio(BaseModel):
    normalize: bool = True
    cleanup: bool = False

class ExportRequest(BaseModel):
    ...
    audio: ExportAudio = Field(default_factory=ExportAudio)
```

Layers and markers are `list[dict]` already, so their `autoEdit` field needs no schema change.

## Error Handling

| Where | Failure | Result |
|---|---|---|
| Gather: upload | network / unsupported file | Wizard shows the FriendlyError message; Create is not run (no project yet) |
| Gather: analyze | FFmpeg error, no audio | `timing` and `voice` steps skipped with a warning; untimed captions fall back to `spreadEvenly(0, Video_End)` with `estimated: true` and the warning "Timing spread evenly: could not read the audio"; sections fall back to gaps between captions |
| Gather: stock | no key | whole step skipped with warning (Req 8.9) |
| Gather: stock | no result for a word / one request fails | that Section skipped, noted; continue (Req 8.8) |
| Gather: cutout | `rembg_missing`, `rembg_model`, `cutout_failed`, edge check | step skipped with a warning naming the cause (Req 8.5) |
| Gather: music | no Brand_Kit track or media missing on the backend | step skipped with a warning (Req 8.2) |
| Build: any step throws | bug or bad data | that step `failed` with a warning; the project from the previous step is kept; the next steps run (Req 5.7) |
| Recipes | invalid built-in JSON | build-time test fails (a test parses every file in `recipes/`) |
| Recipes | invalid user recipe | dropped on load with a toast |
| Export: loudnorm | pass 1 JSON missing | export finishes without normalisation; result warning "Loudness not normalised: could not measure" |
| Export: duck | no voice segments (silent voice) | duck expression = 0 dB (no change) |
| Export: duck expression | > 300 merged segments | segments merged with a larger gap (1 s) until ≤ 300, so the expression stays small |

All user-facing texts follow the app tone: short, plain, with the fix ("Add a key in Settings").

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Prework summary (classification of the acceptance criteria). Criteria not listed are UI, smoke or example tests (Req 5.1–5.5, 5.8, 10.1–10.7, 11.1, 13.1, 13.3, 13.4, 13.7, 14, 15, 16).

- 1.2, 1.3, 1.4: PROPERTY (script parse: captions = non-`##` lines, parts → lines, markers at the next caption start). 1.5: PROPERTY (SRT/VTT cue times kept, round trip through a formatter).
- 2.3–2.7: PROPERTY on `lay_out` (back-to-back, clamped, weight-proportional over speech time). 2.2: INTEGRATION (FFmpeg); covered by the synthetic-audio test 14.6.
- 3.2: PROPERTY (`shiftAll`). 3.3: EXAMPLE.
- 4.2, 12.2: EXAMPLE (one undo step). 4.4: PROPERTY (clamp). 4.5, 4.6: EXAMPLE.
- 5.7: PROPERTY with mocked deps (any set of failing steps).
- 6.2–6.5: PROPERTY (sections). 6.6: PROPERTY (auto-stack 22 chars, Req 14.4).
- 7.1–7.3, 7.5: PROPERTY (motion keyframes continuity and values). 7.4: PROPERTY (main track, audio unchanged). 7.6: EXAMPLE. 7.7: PROPERTY (zone move/resize stays valid). 7.8: PROPERTY (placement).
- 8.1, 8.7, 8.10–8.12: PROPERTY over random inputs (item shapes). 8.2, 8.5, 8.8, 8.9: EDGE_CASE inside property 5 / examples.
- 9.1: PROPERTY (model-based check function).
- 10.2: PROPERTY (recipe round trip).
- 11.2: PROPERTY (marker ops). 11.3: EXAMPLE.
- 12.1, 12.3: PROPERTY (strip/run-again idempotence). 12.5: PROPERTY (boundary drag keeps sections valid).
- 13.2, 13.5: INTEGRATION (FFmpeg, Req 14.8). 13.6 + 13.5 envelope math: PROPERTY on `duckGainDb`.

Property reflection: "captions = lines" and "parts → lines" are one parse property. "Push-in values" and "no instant jumps" stay separate (one checks values at section edges, the other checks continuity everywhere). "Run again does not stack" and "strip removes only tagged items" are combined into one idempotence property. "Hook/end card/broll shapes" are combined into one item-shape property. Determinism is part of the idempotence property.

### Property 1: Script parse keeps lines, line parts and sections

*For any* list of script lines (random text lines, random `##` lines, random " / " and "|" separators), parsing gives exactly one caption per non-empty non-`##` line in order; each caption's `lines` equal the trimmed parts split on " / " and "|"; and each `##` line gives one Marker whose label is the trimmed text after `##` and whose time equals the start of the next caption.

**Validates: Requirements 1.2, 1.3, 1.4**

### Property 2: SRT and VTT cue times round trip

*For any* list of cues with increasing times (millisecond precision) and non-empty text, formatting them as SRT or VTT and importing the result gives captions with the same start, end and text.

**Validates: Requirements 1.5**

### Property 3: Estimated timing is back to back, clamped and proportional

*For any* list of caption texts and any set of speech segments inside `[0, duration]`, `lay_out` returns one span per caption where `start[0]` is the first segment start, `start[i] = end[i-1]` for all i > 0, `0 ≤ start[i] ≤ end[i] ≤ duration`, and, when no minimum-length or clamp adjustment applied, the speech time inside each span is within 0.01 s of `speech × weight[i] / Σweight`.

**Validates: Requirements 2.3, 2.4, 2.5, 2.6, 2.7**

### Property 4: Shift and clamp keep captions inside the video

*For any* captions inside `[0, videoEnd]` and any offset in `[-1, 1]`, every caption from `shiftAll` has `0 ≤ start ≤ end ≤ videoEnd`; captions that need no clamping move by exactly the offset and keep their length; and shifting by `o` then by `-o` gives back the original captions when no clamping happened. The same range invariant holds for `clampCaption` on any caption times.

**Validates: Requirements 3.2, 4.4**

### Property 5: A failed step does not stop the others

*For any* subset of failing gather and build steps (mocked deps that throw, build steps forced to throw), the pipeline finishes, reports each failed step as `failed` or `skipped` with at least one warning, and every step that does not depend on a failed step produces the same items as in the run where nothing fails.

**Validates: Requirements 5.6, 5.7, 8.2, 8.5, 8.9**

### Property 6: Detected sections use only candidate boundaries and respect lengths

*For any* timed captions (random lengths and end punctuation), random silences and Video_End, `detectSections` returns sections that cover `[0, Video_End]` without gaps or overlaps; every inner boundary is the end of a Candidate_Boundary caption; every section is at least 6 s long when Video_End ≥ 6; and when the 8–14 s window after a boundary contains a valid candidate, the next boundary is in that window and has the longest pause among the window's valid candidates.

**Validates: Requirements 6.3, 6.4, 6.5**

### Property 7: Section markers define the sections

*For any* set of `kind:'section'` markers inside `(0, Video_End)`, `sectionsFromMarkers` returns sections whose inner boundaries are exactly the sorted marker times, covering `[0, Video_End]`, each named with its marker label.

**Validates: Requirements 6.2, 10.5**

### Property 8: Auto-stack lines stay within 22 characters

*For any* word sequence where every word has at most 22 characters, every line produced by the Story splitter has at most 22 characters, the lines joined with spaces equal the input words in order, and a final line of one word is accepted.

**Validates: Requirements 6.6, 14.4**

### Property 9: Speaker push-in reaches its values at section edges

*For any* valid sections, the speaker scale equals 1.00 at the first section start and at `s + r` of every later section, equals 1.08 at every section end, and stays within `[1.00, 1.08]` at all times; speaker blur is 0 outside `[b − 0.3, b + 0.3]` of every boundary b and peaks at b.

**Validates: Requirements 7.1, 7.2, 7.5**

### Property 10: Speaker motion has no instant jumps

*For any* valid sections (each at least 1 s long) and any time t inside the video, `|scale(t + 1/30) − scale(t)| ≤ 0.03`, `|panX(t + 1/30) − panX(t)| ≤ 0.02`, and every speaker keyframe uses `easeInOut`. (Bound: the cubic easeInOut has a peak slope of 3 × Δv / duration; the shortest reframe is 1/3 s.)

**Validates: Requirements 7.3**

### Property 11: Auto edit leaves the main track and audio uncut

*For any* base project and inputs, the built project's main video track has the same clips with the same `mediaId`, `trackStart`, `in`, `out` and `speed` as the base, and no voice audio item is removed or cut.

**Validates: Requirements 7.4**

### Property 12: Face zone edits stay valid

*For any* face zone inside the frame and any drag delta and corner, `moveZone` and `resizeZone` return a rectangle inside `[0,1]²` with width and height at least 0.1.

**Validates: Requirements 7.7**

### Property 13: Text items stay outside the face zone

*For any* face zone, text box and set of blocked rects, when `placeOutside` returns a rect, that rect does not intersect any blocked rect and lies inside the frame margins; a rect that is already clear is returned unchanged; and applying `placeOutside` twice equals applying it once. For any built project where every placement succeeded, no text box intersects the Face_Zone.

**Validates: Requirements 7.8, 14.7**

### Property 14: Optional items have the specified shape

*For any* Video_End ≥ 8 s, hook title, CTA text, Brand_Kit and stock results, the built project has: a hook text layer exactly from 0 to 2.5 s when the hook title is non-empty; an end card from Video_End − 4 to Video_End inside Safe_Zone_Top, with the disclaimer text exactly when the disclaimer is on, when the CTA is non-empty; music clips with volume in `[0.06, 0.08]` and `duck: true` covering `[0, Video_End]` when music is on and a track exists; and for each Section with a stock result, one overlay of 2.5 s inside that Section at 0.8 size with 0.2 s fades.

**Validates: Requirements 8.1, 8.7, 8.10, 8.11, 8.12**

### Property 15: Checks match their conditions

*For any* project (random caption sizes, positions, times past or before Video_End, estimated flag, face zone) and section list, `autoEditChecks` contains a check of each kind if and only if its condition in the checks table holds, and each check's target names an existing item or a time inside `[0, Video_End]`.

**Validates: Requirements 9.1, 9.2**

### Property 16: Recipe round trip

*For any* valid Recipe, `parseRecipe(JSON.parse(JSON.stringify(recipe)))` returns `ok` with a recipe equal to the original; for any JSON with an unknown step key or an out-of-range number, `parseRecipe` returns an error.

**Validates: Requirements 10.2**

### Property 17: Marker operations

*For any* project and marker operations, `addMarker` adds exactly one marker at the clamped time; `renameMarker` changes only that marker's label (an empty label leaves the project unchanged); `moveMarker` changes only that marker's time and keeps it inside `[0, timelineDuration]`; `deleteMarker` removes only that marker.

**Validates: Requirements 11.1, 11.2**

### Property 18: Run again replaces and never stacks

*For any* base project (with random user captions, layers and markers) and inputs, `stripAutoEdit(build(p))` equals `stripAutoEdit(p)`; building twice with the same `runId` gives deep-equal projects (determinism); and building on the result of an earlier build with a new `runId` gives the same items as building on `p`, up to item ids, so no item exists twice.

**Validates: Requirements 12.1, 12.3, 14.7**

### Property 19: Dragging a section boundary keeps sections valid

*For any* sections and any drag of boundary k to time t, the rebuilt sections still cover `[0, Video_End]` in order, boundary k equals `t` clamped to keep both neighbours at least 1 s long, and the other boundaries are unchanged.

**Validates: Requirements 12.5**

### Property 20: Duck gain follows the voice

*For any* voice segments and any time t, `duckGainDb(t)` lies in `[−12, 0]`; it equals −12 for t in `[s + 0.2, e]` of any segment; it equals 0 when t is outside `[s, e + 0.4]` of every segment; and its slope is at most 12/0.2 dB per second.

**Validates: Requirements 13.5, 13.6**

## Testing Strategy

**Property tests.** Frontend uses `fast-check` (devDependency in `frontend/package.json`), 100 runs per property (`fc.assert(prop, { numRuns: 100 })`). Each test is tagged with a comment: `// Feature: story-captions-auto-edit, Property N: <title>`. The backend Property 3 uses a seeded loop of 100 random cases in pytest. Tests cover the pure functions only; I/O is mocked through `Deps`.

**Example and integration tests.** Files follow the existing layout. Req 14 names the content of each one.

| File | Content |
|---|---|
| `frontend/src/lib/parseCaptions.test.ts` (extend) | P1, P2; `##` parsing; SRT, VTT, plain |
| `frontend/src/lib/captionTiming.test.ts` (extend) | P4; Shift_Slider one undo step per drag; Replace = one undo; Add caption at Video_End blocked |
| `frontend/src/lib/stackOps.test.ts` (extend) | P8; emphasis scoring with the stopword list |
| `frontend/src/lib/presets.test.ts` / `fonts` tests (extend) | three line fonts set independently; both Story looks; system fonts listed only when present (Req 14.1) |
| `frontend/src/lib/storyLooks.test.ts` (new) | one-by-one timing, instant replace, number pop only for captions with digits (Req 14.3) |
| `frontend/src/lib/autoEdit/sections.test.ts` | P6, P7, P19 |
| `frontend/src/lib/autoEdit/motion.test.ts` | P9, P10, P11 |
| `frontend/src/lib/autoEdit/placement.test.ts` | P12, P13 |
| `frontend/src/lib/autoEdit/build.test.ts` | P5, P14, P15, P18; expected items for `scripts/fixtures/sample-script.txt`; one undo reverts everything (store test) |
| `frontend/src/lib/autoEdit/recipes.test.ts` | P16; every file in `recipes/` parses |
| `frontend/src/lib/markerOps.test.ts` | P17; M key ignored in a text field; each op is one undo step |
| `shared/audioDuck.test.ts` (run by frontend vitest) | P20 |
| `render/stack.test.ts`, `render/story.test.ts` (extend) | three lines at their own positions, blurred shadow, export = preview for a stacked caption, Story_Phrase widths within 5% of 85 / 79 / 30 % (Req 14.2) |
| `backend/tests/test_speech_timing.py` (extend) | P3; synthetic FFmpeg tone bursts with known gaps, every boundary within 0.3 s (Req 14.6) |
| `backend/tests/test_export_audio.py` (new) | `duck_expr` matches `duckGainDb` on sample points; synthetic voice bursts + music: ducked music RMS drops ≥ 10 dB during bursts; a sample export measures −14 ± 1 LUFS and TP ≤ −1 dBTP with `ebur128` (Req 14.8); `loudnorm` JSON parse |
| `backend/tests/test_cutout.py` (extend) | `cutout_edge_check` with synthetic alpha frames: empty, full, rough-edged, good |

Run only the related test files during each task; the full suite (`npm test`) runs once at the end (CLAUDE.md).

**Phase 8 scripted checks (Req 15).**

- `render/style-review.ts`: renders the Story_Phrase on #93A491 at 1080x1920 with the Story look and the Story 3-families look into `docs/style-review/story-stack.png` and `docs/style-review/story-stack-3-families.png`, and prints each line's width as a percentage of 1080.
- `scripts/check-autoedit.mjs` (Playwright, viewport 1366x768, at most 6 screenshots into `docs/style-review/check/`; `docs/screens/` is never read per CLAUDE.md): duplicates the Deepavali project in IndexedDB as "Deepavali copy" (or uses `scripts/fixtures/sample-script.txt` when its caption lines are missing), runs the Auto edit through the wizard, then reads the store and checks: caption boxes are in the top half; `lineTiming === 'onebyone'`; no `textInFaceZone` check; the main clip scale sampled at 30 fps never changes by more than 0.03 per frame; one `undo()` gives a project equal to the bare one. It then exports at 1080p through the API and runs `ffmpeg -i out.mp4 -af ebur128=peak=true -f null -` to print integrated LUFS and true peak.
- The final report (≤ 3 lines per phase in PROGRESS.md, Req 16.2) lists per phase what was built and skipped, the widths, LUFS / true peak, sections, warnings, the three paths and `cp docs/style-review/story-stack.png docs/style-review/story-stack-3-families.png <export.mp4> ~/Downloads/`.
- No git commands are run (Req 16.1).
