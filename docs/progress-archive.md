# Progress archive (phases 1–7, rounds 2–13)

## Status: all 7 phases done + rounds 2–12

| Phase | State | Verified by |
|---|---|---|
| 1. Setup, README, start script, `/api/system/check`, Home + Upload with real upload, proxy and errors | Done | pytest e2e; browser: upload → 540p proxy → editor |
| 2. Editor layout, player, caption overlay (drag/resize/snap/safe zones), properties, undo/redo, autosave | Done | browser: drag + one-step undo; vitest undo grouping |
| 3. Timeline: captions, multiple video clips, music, split/trim/delete, playhead, shortcuts | Done | browser: 2 clips + music, playback across clips; vitest projectOps |
| 4. Captions panel: Import/Paste/parser/List + Find & replace | Done | vitest parser (SRT/VTT/timestamped/plain); browser paste + sync |
| 5. Generate: Whisper + Ollama Tanglish + spelling settings + word list + sync | Done | pytest (demo Whisper, fake LLM, rule-based fallback); real faster-whisper load + VAD |
| 6. Export: ASS builder, FFmpeg render with progress/cancel, .srt/.txt | Done | pytest e2e + cancel; browser 1080×1920 export; frame checked visually |
| 7. Polish: media panel, presets, animations, emoji, Tamil-script toggle, error states, tests | Done | build + tests green |

Test totals: frontend 22 (vitest), backend 27 (pytest), canvas snapshot 8/8 presets. `npm run build` has no type errors.

## Round 2: CapCut-style editor + fixes (done)

| Item | State | Verified by |
|---|---|---|
| 4 resizable areas (react-resizable-panels), sizes saved in localStorage, 100vh with no page scroll | Done | browser: dragging dividers resizes the player and the video grows |
| Horizontal icon tabs (Media, Audio, Text, Captions, Styles, Animate, Settings) + sub-menu column | Done | browser |
| Player: fit-to-area canvas (ResizeObserver), zoom Fit/50–200% + Ctrl+wheel, Space+drag pan, fullscreen | Done | browser: 200% scrolls, fullscreen on/off |
| Auto ratio from the first video added to an empty track | Done | vitest |
| Captions positioned in the video frame, drag clamped inside it, corner = font size, sides = width | Done | browser: dragged off-frame → stops at the edge |
| Safe zones: faint outline, only while dragging (or "always show" toggle), label in a tooltip | Done | browser |
| Auto captions: compact view + "More options", single progress indicator, blocks stream onto the timeline | Done | browser + backend `partial` |
| Properties: project (ratio, background) / Text, Animation (In/Out/Loop), Highlight tabs | Done | browser; ASS export test for out/loop/keyword colour/bold/italic |
| Timeline: CapCut toolbar, track headers (lock/hide/mute), filmstrip thumbnails, Ctrl+wheel zoom, Fit | Done | browser; `/api/media/{id}/thumbs` |
| Speech-model download fix: own resumable downloader with MB progress + stall retry | Done | `medium` downloaded and ran (correct "no speech" on a test tone) |
| Overlapping captions: stacked lanes on the timeline, "Overlaps" tags + one-click "Fix overlaps" in the Caption list | Done | browser; vitest packLanes/fixOverlaps |
| Backend no longer hangs on reload (`--timeout-graceful-shutdown 3`) | Done | |

## Round 3: clean-up pass for small screens (done)

Before/after screenshots at 1366×768 and 1920×1080 (browser viewport with tabs + bookmarks bar: 1366×625, 1920×940) are in `docs/screens/`. Re-take them with `node scripts/screens.mjs <label>` while `npm run dev` runs.

| Item | State | Verified by |
|---|---|---|
| Left tabs: labels when ≥56px per tab, else icon-only + tooltip; <1440px wide = 5 tabs + "More ▾" (Animate, Settings); accent text + 2px underline, no boxes | Done | screenshots |
| Track headers 120px, full names (Captions / Video / Music), lock/eye/mute only on hover (or when active) | Done | screenshots |
| Compact mode (<820px tall): 44px top bar, 32px buttons, icon-only Find & replace, timeline 34%, tracks 32/48/32, 36px timeline toolbar, one-time "Press F11" tip | Done | screenshots |
| All panel header rows (tabs / Player / Project / caption tabs) exactly 40px and aligned | Done | screenshots |
| No borders inside panels; shades only (#0e0e11 / #16161a / #1f1f25 / hover #26262c); 1px dividers only between the 4 areas; button roles primary / secondary / icon | Done | screenshots |
| Styles: 2-column 72px sample tiles; click = apply to selected; ⋯ / right-click = Apply to all, Set as default, Delete; "+ Save style" tile; every view opens scrolled to top | Done | screenshots |
| Ratio only in the player bar; Project panel = background + "Click a caption to edit it" | Done | screenshots |
| Preview matches export: font size = export px (1080-wide 9:16/1:1, 1920-wide 16:9), preview scale = frame width / export width; export converts CSS em → libass size with each font's (winAscent+winDescent)/unitsPerEm and places each line itself so line spacing = CSS line-height | Done | measured: first line = 69.3% of frame width in both the 1080×1920 export and the preview (it was ~1.76× smaller in the export before) |
| Default size 64 (9:16) / 56 (16:9) | Done | |
| Single caption lane: drags/resizes clamp at neighbours (0.05s gap), min 0.3s, new caption at playhead goes after the current one or splits it, blocks <40px show "T" + tooltip, one-off overlap migration on project load | Done | vitest (fixOverlaps, placeNewCaption, neighbourBounds) |
| Player: 12px padding, 40px bar, safe zones only while dragging or when toggled | Done | screenshots |
| Ruler: labels on whole seconds only (no repeated labels when zoomed in) | Done | screenshots |

## Round 4: more caption styles and fonts (done)

| Item | State | Verified by |
|---|---|---|
| 18 caption fonts (was 4): Bold (Poppins, Montserrat, Archivo Black, Rubik), Display (Anton, Bebas Neue, Oswald), Fun (Bangers, Luckiest Guy, Lilita One, Righteous, Permanent Marker, Pacifico), Clean (Inter), **Tamil** (Mukta Malar, Baloo Thambi 2, Hind Madurai, Catamaran) | Done | all files present (pytest) |
| Variable fonts frozen to static heavy instances with fontTools, so libass and the browser render the same outlines (fixes the earlier Montserrat/Inter mismatch) | Done | fc-scan: every file single-weight |
| 20 built-in styles (was 3) with filter chips: All, Popular, Bold, Fun, Clean, Boxed, Tamil, Mine | Done | browser |
| Visual font picker: fonts drawn in their own face, grouped, searchable ("tamil"), Tamil fonts marked, floats above panels | Done | browser |
| Tamil letters in a Latin-only font fall back to Mukta Malar in preview AND export (only the Tamil letters switch) | Done | exported frames + pytest |
| Tamil script toggle / Auto captions in Tamil switch to a Tamil font automatically | Done | |
| Export wraps lines with real glyph advances (fontTools) instead of an average width | Done | pytest |
| UI font split from caption fonts (`/ui-fonts/InterVariable.ttf`) so the UI isn't ExtraBold | Done | browser computed style |

## Round 5: Tanglish only (done)

- Removed every Tamil-script option from the UI: the Auto captions language menu (always Tanglish), the "Tamil script" button on captions, the "Tamil" style filter, and the Tamil labels in the font picker.
- The four Tamil-capable styles are kept as Tanglish styles: **Rounded** (Mukta Malar), **Chunky** (Baloo Thambi 2), **Label** (Hind Madurai, boxed), **Smooth** (Catamaran). They sit in Popular/Bold, Fun, Boxed and Clean. Their fonts are in the font picker's "Rounded" group.
- The backend still supports Tamil script internally, and the export still has a silent fallback for any stray Tamil letters, but nothing in the app creates Tamil-script captions now.

## Round 6: switching styles (done)

- Text tab: with a caption selected, clicking a style tile **restyles that caption** (heading "Change style", the current style has a mint ring). With nothing selected, it adds new text. "+ Add new text" always adds.
- Adding text never fails. It uses the playhead if there's room, then the next free gap, then the end of the last caption. This replaces the "No room for a new caption" message.
- Identical toasts no longer stack.

## Round 7: import your own fonts (done)

- Font picker → **Import font (.ttf / .otf)**. The backend checks the file with fontTools, reads its real family name and weight, and freezes variable fonts to one weight (700). It saves the font as `backend/fonts/user-*.ttf` and registers it in `backend/fonts/user-fonts.json`. Preview and export both use it immediately, with no restart. Imported fonts show in a "My fonts" group with a remove (×) button.
- Refused with a clear message: .woff/.zip, files over 20 MB, unreadable files, fonts with no English letters, and names that clash with a built-in font. Importing the same font again replaces it.
- API: `GET /api/fonts/user`, `POST /api/fonts/upload`, `DELETE /api/fonts/user/{family}`.
- Tested: pytest uploads a static and a variable font, checks name/weight/freezing, confirms libass selects the uploaded file for export, then deletes them. Also checked in the browser (import → caption switches to it).

## Round 8: premium caption styles with a canvas renderer (done)

**One renderer, two places.** `shared/captionRenderer.ts` draws captions with Canvas 2D only (fillText, strokeText, shadows, gradients, roundRect, globalAlpha, transforms, letterSpacing).
- Preview: `frontend/src/components/PremiumCanvas.tsx` puts a `<canvas>` exactly over the video frame and redraws every animation frame. The DOM overlay is kept only for selection handles, dragging and in-place editing; for premium captions its box is sized from the renderer's own layout.
- Export: `render/overlay.ts` (Node + `@napi-rs/canvas`, MIT) draws every frame at export size and pipes raw RGBA into FFmpeg. Frames with no visible caption reuse a cached transparent buffer. The Python backend starts it and reads FFmpeg's progress.
- Glass card frost in the export: the Node frame is W×2H (captions on top, a white rounded-box mask below). FFmpeg blurs the video, `alphamerge`s it with the mask and overlays it under the captions. In the preview, the renderer draws the current video frame with `ctx.filter = blur()` inside the box.

**Fonts:** `backend/scripts/fetch_premium_fonts.py` downloads Montserrat 800/900, Poppins 600/700/800, Anton, Bebas Neue, Instrument Serif Italic, Archivo Black, Inter 500/600/700 and Noto Sans Tamil into `assets/fonts`. Variable fonts are frozen to the exact weight, and each file is renamed to its own family ("VSP Montserrat 900"), so FontFace (browser) and GlobalFonts.registerFromPath (Node) can't pick a different weight. The browser waits for fonts before drawing.

**Presets** (`shared/premiumPresets.ts`, JSON format from the spec, relative sizes): Spotlight, Editorial, Hype, Karaoke sweep, Glass card, Duo tone, Neon, Golden gradient, matching the design board.

**Motion and quality rules:**
- Entrance: spring pop 0.8 → overshoot → 1.0 over 180 ms, with a 40 ms word stagger; captions fade out over 120 ms.
- The active word follows the word timings and scales around its own centre.
- Lines are balanced (max 2) and shrink to fit; a word is never cut. The gap between words leaves room for the active-word scale and pill.
- Default position is y = 62% (9:16) / 78% (16:9).
- The keyword is the LLM's `emphasis` word, or the longest word when there is none.

**UI:**
- Styles → Premium: animated tiles, each running the real renderer. Click applies to the selected caption. "⋯" / right-click gives Apply to all, Set as default (new captions use it), Duplicate and edit, and Delete for your own copies.
- The premium editor in the Text tab covers font, size %, case, tracking, solid/gradient fill, stroke, shadow, glow, glass card, current-word colour/pill/scale/lift, upcoming opacity, keyword, entrance and tilt, with Save as my style and Apply to all.
- The simple "Neon" style was renamed "Glow" to avoid a clash with premium Neon.

**Export dialog:** "Best quality" (canvas renderer for premium styles; simple styles still use libass in the same FFmpeg command) or "Fast export (simple styles)" (everything through libass, with premium styles approximated). Without Node it falls back to fast and shows a warning.

**Tests / evidence:**
- `npm test` now also runs `render/snapshot.test.ts`: every preset drawn at 1080×1920 in Chrome (Playwright) and in Node. Differing pixels are 0.12–0.44% of the frame (limit 1%).
- `backend/tests/test_premium_export.py`: a real export mixing Spotlight + Glass (canvas) and a simple caption (libass), plus fast mode.
- `node render/samples.ts` (or `npm run samples`) wrote 4-second 1080×1920 samples to `docs/style-samples/<id>.mp4`.
- `scripts/check-premium-ui.mjs`: fresh-browser end-to-end check (apply Spotlight → Duplicate and edit Neon → Best-quality export). It passed with no page errors.

## Round 9: "everything is dancing" (done)

- Cause: a Pulse loop stayed on captions after switching styles (e.g. Glow → Pop kept Glow's pulse), and loop animations ran forever, even when paused. The premium tiles also animated constantly.
- Fix: applying a style resets loop/exit animation, italic and keyword colour to that style's own values. Loop animations (pulse/wiggle) only move during playback, so captions stay still while you edit (the export is unchanged). Premium style tiles show a still frame and animate on hover only.
- Verified in a fresh browser: Glow → Pop leaves no loop; a pulsing caption has 1 visual state while paused and 9 while playing; tiles are static without hover.

## Round 10: storytelling reel editor (done)

Overlays, keyframes, layouts, transitions, text templates, effects, sounds and B-roll, with one compositor shared by preview and export.

1. **Multi-track timeline**: Text tracks, Captions, Overlay 1..N, Main, Music, Sound effects. Each item has a transform (position, size, scale, rotation, pan), opacity, blur and blend mode. Drag media from the bin onto an overlay track, or onto the dashed "new overlay track" strip to create one. Overlapping drops go to a free track automatically. Items move (also to another track of the same kind), trim, split (S) and delete. Track hide, mute and lock work as before.
2. **Keyframes**: a ◇ diamond next to every animatable property adds or removes a keyframe at the playhead. Once a property has keyframes, moving a slider or dragging on the video writes a keyframe. Easing options are Linear, Ease in-out and Spring. Diamonds show on the timeline blocks. Motion presets: Ken Burns in/out, Pan left/right, Punch zoom.
3. **Layouts tab**: Full B-roll, Split top (35%), Split bottom, Side by side, PiP card, PiP circle. The split divider can be straight, wave or torn paper, with colour, thickness (6–14), amplitude and wavelength. PiP card has corner radius (4–40), border, shadow and a scale-in. With no overlay selected, a layout asks which photo or video to use.
4. **Text templates** (Text tab, each one its own layer): Hook stack, Big number (counts up over 600 ms), Keyword title, Lower-third badge, End card, Headline card (generic newspaper style, no real names). Fields are edited in Properties. Lower-third and End card are filled from **Settings → My brand** (handle, subtitle, button text, logo).
5. **Transitions** (Effects tab): cross dissolve, flash white, light leak, zoom blur in/out, whip pan left/right, shake, glitch. Drag one onto a cut on the main track, or onto the start or end of an overlay. A click adds it to the cut nearest the playhead, or to the selected overlay. The default is 300 ms; drag the badge's edge on the timeline, or type the duration in Properties.
6. **Effects** on a clip, an overlay, or an **adjustment layer** (affects everything below it): light leak, film grain, vignette, motion blur, speed tunnel, glow, colour tint, black & white. **Speed** 0.25–4× on main clips and video overlays keeps pitch (FFmpeg `atempo` chain on export, `playbackRate` in the preview). Captions follow a clip when its speed changes.
7. **Sounds tab**: 8 CC0 sounds made for the app (`scripts/make_sfx.py`; `assets/sfx/LICENSES.md`), each with listen and add buttons, or drag to the timeline. **Add auto SFX** puts a whoosh on transitions, a swoosh on plain cuts and a pop when text appears, at 40% by default. Running it again replaces the old ones.
8. **Auto captions → Key phrases only**: the LLM picks one 2–6 word phrase every 3–6 s. Without Ollama, a heuristic picks phrases with numbers first, then questions, then the densest words. Each phrase becomes a Big number layer (if it has a number) or a Hook stack in the top third.
9. **Media → B-roll**: "Add B-roll here" (one click puts a photo or video over the speaker at the playhead); **Suggest B-roll moments** (yellow markers on the ruler with a search word); optional **Pexels / Pixabay** search and import. You enter your own free keys in Settings → Stock media. Keys are stored only in `data/settings.json` (chmod 600) and never sent to the browser. Without a key, search is disabled and nothing is sent. Imports only accept HTTPS links on the providers' media hosts.
10. **One compositor** (`shared/compositor.ts`, `shared/fx.ts`, `shared/textTemplates.ts`, `shared/layers.ts`) draws every frame in the editor (canvas, about 0.6× resolution while playing, full when paused) and in the export (`render/compose.ts`). The export decodes each video with FFmpeg into raw frames, composes them with `@napi-rs/canvas` and pipes them back into FFmpeg. Audio = main voice (concatenated, speed-adjusted) + overlay audio + music + SFX through `adelay` + `amix`. Simple captions are still burned in with libass on top; premium captions are drawn by the compositor. Projects without layers, transitions, effects or speed changes keep using the old fast path.
11. **Sample**: `backend/.venv/bin/python scripts/make_storytelling_sample.py` builds a 20 s reel through the real API and saves `docs/samples/storytelling.mp4` at 1080×1920, 20.0 s, with audio. Scenes: hook stack at 0 s, Ken Burns photo with light leak at 3 s, split top with red wave at 7 s, zoom blur back to the speaker at 12 s, lower third at 15 s, end card at 18 s, plus auto SFX and two captions. The speaker and B-roll are synthetic FFmpeg footage. Export time: 14 s.

Tests: `frontend/src/lib/layerOps.test.ts` (keyframes, easing, track placement and draw order, speed, auto SFX) and `backend/tests/test_storytelling.py` (a real compositor export with a hook, a split-top wave overlay, a B&W adjustment layer, a 2× clip with a zoom transition and SFX; it checks duration, audio and pixels). It also covers the key-phrase heuristic, B-roll suggestions, mocked stock search, the import host allow-list, and the SFX pack. `scripts/check-story-ui.mjs` runs the whole flow in a fresh Playwright browser (template → split layout → keyframe → transition → auto SFX → preview pixels → Best-quality export) with no page errors.

Fixed on the way: zustand selectors that returned a new `[]` each call caused a render loop (blank editor). They now use a stable empty constant.

## Round 11: pasted word-timing lists (done)

- Pasting lines like `0.08 0.561 Deepavalikku` (start, end, word; Whisper/aligner output) used to become one giant caption. Paste script and Local captions now detect this format ("word timings detected"). They group the words into short captions: at most 4 words or 32 letters, with a new caption after a pause over 0.45 s or a full stop. The exact word times are kept, so word-by-word highlight works and "Sync timing to audio" is hidden for this format. Tests are in `parseCaptions.test.ts`.

## Round 12: overlays from any image or video + overlay tools (done)

1. **Files**:
   - Photos: JPG, PNG, WebP; transparency is kept.
   - Animated GIF and animated WebP become looping video items. Pillow reads frame timings. FFmpeg 4.4 can't decode animated WebP, so it is converted once to PNG-in-MOV with alpha. A single-frame GIF becomes a PNG.
   - Videos: MP4, MOV, MKV, WebM. Overlay audio is kept but muted by default, with a mute toggle and a volume slider.
   - Transparent video: WebM VP9 with alpha (detected from `alpha_mode=1` and decoded with `-c:v libvpx-vp9`, because FFmpeg's built-in vp9 decoder drops alpha) and MOV ProRes 4444 (`yuva*`). Both are decoded as RGBA in the export. The browser gets a WebM VP9 + alpha preview copy, since ProRes doesn't play in browsers.
   - Unsupported or broken files get a clear error that lists every supported format.
2. **Overlay tools** (Properties, when an overlay is selected):
   - Transform: position, size, scale, rotation, flip H/V, crop (drag the yellow handles on the video, or use the 4 crop sliders) and opacity. All are keyframeable with ◇.
   - Blend: Normal, Screen, Multiply, Overlay, Lighten, Darken.
   - Mask: none, circle, rounded rectangle (radius), heart, star, wave edge; feather 0–50 px; invert.
   - Border (colour, width) and drop shadow (blur, X/Y offset, colour, opacity).
   - **Chroma key**: on/off, colour picker plus "Pick on video" eyedropper (keying pauses while picking), strength, edge softness and spill removal. One function, `chromaKey()` in `shared/fx.ts`, runs in both the preview and the export. It measures distance in the CbCr plane, so shadows on the screen key out too.
   - **Remove background** (photos): runs `rembg` (u2net, ONNX) locally in the backend as a job with progress. The model (about 170 MB) downloads into `backend/models/rembg` on first use. The overlay switches to the new transparent PNG and keeps `originalMediaId`, so "Restore original" or Ctrl+Z brings the photo back.
   - Video overlays: speed 0.25–4×, freeze frame at the playhead (splits and inserts a 2 s still), reverse (backend makes a reversed copy, alpha kept as PNG-in-MOV, audio reversed; click again to go back), and loop.
3. **Compositor**: each overlay is drawn on its own canvas (box size). Content (cover fit, pan, zoom, flip) → chroma key → effects → mask (feathered or inverted shape ∩ crop) → border, then blended onto the frame with the transform and drop shadow. This is the same code in the browser and in Node.
4. **Check**: `scripts/make_overlay_sample.py` builds a 10 s project through the real API, with a transparent PNG logo, a looping GIF, a green-screen MP4 with chroma key, a WebM with alpha, and a photo with its background removed by the real rembg model. It exports `docs/samples/overlays.mp4` (1080×1920, 10.0 s, with audio). `scripts/check-overlay-parity.mjs` loads the same project into the editor in a fresh browser and compares the paused preview canvas with the export at 1.2 / 2.6 / 5.0 / 8.7 s: at most 1.89% of pixels differ by more than 48/255. The remaining differences are 1–2 px outlines from 540p preview copies vs full-size decoding, and the GIF frame phase. It passes, with no page errors.
   `scripts/check-overlay-ui.mjs` clicks through the real UI: unsupported-file error, import, flip, heart mask, feather, shadow, crop-handle drag, eyedropper chroma key, freeze frame, reverse, Remove background and Restore. All pass.
   Backend tests: `tests/test_overlays.py` covers every format (alpha and animation detection, preview copies keep alpha), the unsupported-file error, reverse with alpha, remove-bg (mocked model), and a composited export checked by pixels: chroma key, WebM alpha, heart mask, GIF still looping after its length.

Fixed on the way: the synthetic green-screen video didn't actually move (`drawbox` expressions are evaluated once), so it is now built with `overlay`.

## Round 13: boxed caption styles in the export (done)

- Problem, seen in a real 4K export with the "Box" style and word highlight:
  - libass's per-line opaque boxes (BorderStyle 3) overlapped, so line 2's box covered the bottom of line 1 (descenders cut off), and the box seemed to come and go on dark backgrounds.
  - The highlight was a thicker border, so the green pill didn't line up with the dark box.
- Fix in `services/ass_builder.py`: the box and the highlight pill are now ASS vector shapes measured from the font's real glyph advances. That gives one rounded box around the whole caption (CSS padding 0.12em × 0.3em) and a rounded pill (0.16em radius, 0.15em side padding, font-content height) behind the active word, exactly like the preview. Layers: box 0, pill 1, text 2, so shapes never cover text. This applies to every style with word highlight, not only boxed ones.
- Checked on the user's own video and captions: export frames match the editor preview side by side. `tests/test_ass.py` updated (one box shape, one pill per word event that moves with the word, no BorderStyle 3).

