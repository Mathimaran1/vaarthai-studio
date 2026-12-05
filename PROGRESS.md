# Vaarthai Studio: progress

## Summary (older rounds: `docs/progress-archive.md`; decisions and known limits: `docs/notes/decisions.md`)
- Phases 1–7: upload + proxy, editor, timeline, caption import/parse, Whisper + Ollama Tanglish, FFmpeg/ASS export, polish.
- Rounds 2–6: CapCut-style editor, small-screen clean-up, more caption styles/fonts, Tanglish-only, style switching.
- Rounds 7–9: own fonts, premium canvas caption renderer (preview = export), animation fixes.
- Rounds 10–12: storytelling reel editor (layers, overlays, transitions), pasted word timings, overlays from any media.
- Round 13: boxed caption styles drawn as ASS vector shapes in the export.
- Tests at last count: frontend vitest, backend pytest, render snapshot; `npm run build` clean.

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
