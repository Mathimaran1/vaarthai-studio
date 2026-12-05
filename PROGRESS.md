# Vaarthai Studio: progress

## Summary (older rounds: `docs/progress-archive.md`; decisions and known limits: `docs/notes/decisions.md`)
- Phases 1–7: upload + proxy, editor, timeline, caption import/parse, Whisper + Ollama Tanglish, FFmpeg/ASS export, polish.
- Rounds 2–6: CapCut-style editor, small-screen clean-up, more caption styles/fonts, Tanglish-only, style switching.
- Rounds 7–9: own fonts, premium canvas caption renderer (preview = export), animation fixes.
- Rounds 10–12: storytelling reel editor (layers, overlays, transitions), pasted word timings, overlays from any media.
- Round 13: boxed caption styles drawn as ASS vector shapes in the export.
- Tests at last count: frontend vitest, backend pytest, render snapshot; `npm run build` clean.

## Round 15: calm 1366x768 layout (done)
- Timeline: own drag handle (36% default, min 200 px, `vs-timeline-h`); no Player bar; undo/redo only in timeline; tabs = one scrollable row; Captions/Media views = pill control (short labels, full name as tooltip); inline project rename; project info when nothing selected.
- Text tab: 15 template presets in 5 groups (`lib/textTemplatePresets.ts`), rendered once by the shared renderer, fitted into square tiles (`lib/thumbFit.ts`), cached; pointer-event drag (`lib/templateDrag.ts`). Styles/premium tiles use the same fit rule (`FitBox`).
- Tokens in `index.css` (`.sec-head`, `.prop-row` 88 px label column). Decision: timeline track-head toggles stay 24 px (rows are 24–30 px tall), with tooltips; Media views also got the pill control for consistency.
- Check: `node scripts/check-layout-ui.mjs <dir>` (3 screenshots at 1366x768).

## Round 14: "viral reel" fonts and caption style (done)

- Studied a reference reel (saved privately in `reference/`, gitignored). The style notes are in `docs/reference/viral-reel-style.md`.
- New fonts (OFL), closest free matches to the Gilroy / Proxima Black Italic look:
  - Font picker: **Montserrat Black Italic** and **Poppins Black Italic** (`fetch_fonts.py`; renamed to their own families so libass picks them exactly).
  - Premium renderer: `Montserrat 800i/900i` and `Poppins 900i` (`fetch_premium_fonts.py`).
- Premium preset **Viral**:
  - Two tiers: small white heavy-italic caps on top, big yellow→orange gradient line with a yellow glow underneath.
  - New `blur-in` entrance; `italic` support for the main and duo fonts.
  - The glow is no longer drawn on duo labels.
- The premium editor's font list now includes the italics. Browser-vs-Node parity: Viral 0.11% (pass).


## Round 15: overlays (C1)
- Root cause: the Media panel "+" added to Main (overlay was a second icon), and drag used HTML5 drag-and-drop (unreliable in Brave) onto a thin dashed strip.
- Fix: `+`/double-click = overlay on a new track (image 5 s, video full); pointer-event drag (`lib/mediaDrag.ts`) with ghost + whole-area highlight above Main; "Add media" menu has "Add as overlay"; Fit/Fill/Original buttons.
- Tests: `addOverlay.test.ts`, `test_image_overlay_export_pixel`. Not a git repo, so no commit was made.

## Round 15: caption apply-to-all, resize handles, animations (done)
- Animation cause: the preview used CSS keyframes that fire once when the caption mounts (wall clock, 120–260 ms, ignores the playhead; typewriter off while selected), so scrubbing showed nothing and the Out grid was cut off (tab panel lacked `min-h-0`). Now time-driven by `shared/captionAnim.ts`, mirrored in `backend/services/caption_anim.py` → ASS `\t`/`\fade`; In/Out durations 0.1–1 s (default 0.3), clamped to the caption length.
- Text tab: per-section "Apply to all" + sticky "Apply to all captions" footer (also Animation tab); one undo step, toast with Undo (`applyStyleToAll` in projectOps). New Shadow slider (preview text-shadow = ASS Shadow). Alignment was already correct in preview and export (test added).
- Handles: 4 corners scale font 16–300 anchored to the opposite corner, 2 sides set wrap width; 16 px hit areas; one undo step per drag.
- Choices: premium captions keep their own entrance (Animation tab still points to the Text tab); typewriter now reveals words over the In duration instead of 60% of the caption.

## UI polish at 1366x768 (C4)
- Toasts moved to bottom-right (were covering the Export dialog buttons and the timeline playhead area).
- Timeline Fit leaves room for the "+" / "+ Add music" buttons (were cut off at the right edge).
- Left tab row: wider edge fade so a half-visible tab label ("Layou") no longer shows next to the arrow.
- Settings: two-line checkbox aligned to the first line. Not re-screenshotted (4-shot limit); tsc + tests pass.

## Round 16: premium alignment
- Cause: `layoutCaption` placed every line from the centre (`cx - lw/2`) and the renderer never received `style.align`.
- Fix: `RenderCaption.align` (set in `toRenderCaption` and backend `render_caption`); lines now sit at the left edge / centre / right edge of the maxWidth area; glass card and glow follow the lines.
- Tests: `render/align.test.ts` (3 premium styles x 3 alignments), `test_premium_alignment_in_export`; snapshot test still < 1%.

## Round 17: caption layers + transcript clean-up
- Diagnosis: the 4K "WhatsApp-Video…52025-PM.mp4" source has an old boxed caption set burned in, so the export shows it under the app's captions (not a duplicate in the project: 9 captions, 0 overlaps).
- Whisper ran with language="ta" (forced, tanglish/tamil), no initial_prompt; transcript contained "ссыл" (Cyrillic) and "완전yaal" (Hangul), only 9 captions to 30 s.
- Fix: initial_prompt, `services/transcript_filter.py` (foreign scripts, 4+ loops, "N words removed" warning), Replace/Keep-both dialog, timeline overlap warning, stale word timings ignored (no stray pills).

## Round 18: speech recognition and Ollama removed
- Removed faster-whisper, Ollama/Tanglish, transcript filter, timing service, /api/captions, their tests and Settings spelling/word list (word list was only written by Find & replace). B-roll ideas keep the offline heuristic; upload speech check uses FFmpeg silencedetect.
- Captions: Paste text / Upload file (.srt/.vtt keep times; plain text: 1 line = 1 caption, " / " or "|" = line break) -> Tap to sync (default) or Spread evenly. Replace prompt is Replace/Cancel, one undo step. Caption list kept as a third tab.
- Word timings spread by length (min 0.12 s) and rebuilt on every change when they do not match the text; all captions clamped to the video in the store. Add caption at playhead is disabled at the video end.
- Kept backend/models: it holds only the rembg background-removal model, not Whisper. Whisper models downloaded earlier may still sit in ~/.cache/huggingface (not deleted).
