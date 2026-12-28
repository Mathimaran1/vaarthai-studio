# Reference reel "WhatsApp Video 2026-12-11 at 11.52.44 AM" — frame-by-frame breakdown
720x1280, 30 fps, 47.5 s, 1426 frames. Measured with FFmpeg + numpy/scipy (no OpenCV in backend/.venv):
per-frame mean luma, Laplacian variance (blur), histogram distance (cuts), brute-force scale search + phase correlation
on 90x160 grey frames (zoom / pan), bright edge pixels per row split into yellow / white (text), YCrCb skin blobs
(face, rough: the warm lamp light confuses it), STFT band energy + spectral flux (audio). Scripts: /tmp/ref/*.py (scratch).
Key frames: `reference-11-52-44-keyframes.jpg`.

## Timeline
| time (s) | event |
|---|---|
| 0.0–1.7 | Hook: sticker title "SO YOU PICKED UP" top 5–50 %, yellow + white, icons; wide sitting shot, face y ≈ 0.35 |
| 1.70 | **Flash**: 2 white frames (luma 240/215), then 8 frames of zoom blur into a new scene (silhouette) |
| 2.0–4.8 | Staggered word captions "But how do you take a basic shot" beside the head, white + yellow, mid frame (y 0.1–0.35) |
| 4.83 | Zoom-blur cut (3 frames, no flash), horizontal shake 24–48 px/frame |
| 5.0–5.9 | Medium shot, "Here's how to do this" white, y 0.4–0.55 next to the face |
| 5.77–5.87 | Zoom out to 85 % over 4 frames into a blur cut at 5.90 (graphic scene "in three simple steps") |
| 7.40 | **Flash** (2 white frames); 7.50–8.00 push-in to ≈ 138 % (fast, decelerating) |
| 8.9–9.27 | Whip pan right (40–48 px/frame, blur), into a tighter medium shot; "First," white + yellow ring icon at chest y ≈ 0.45 |
| 11.00 | **Flash** into a graphic scene "One centered medium shot" (yellow/white glow text, centre) |
| 14.9 | Zoom-blur cut 3 frames, scale ×1.24 |
| 16.30 | **Flash**; 16.40→16.83 push-in ×1.25 (13 frames), then ×1.09 more by 17.7 (decelerating ease) |
| 18.2–32 | Screen-recording section (app UI), one white word at y ≈ 0.42, yellow UI; many small clicks/pops |
| 33.47 | **Flash**; 33.57→33.73 push-in ×1.11 |
| 35.53 | Whip/zoom-blur cut (dx 40–48 px/frame for 10 frames) |
| 35.5–40.3 | Silhouette + glow person, staggered white/yellow words around the head |
| 40.33 | **Flash** into graphic "Now hiding becomes being seen" |
| 42.33–42.5 | Zoom out to 87 % + blur cut back to the speaker |
| 42.5–47 | Medium shot, one/two-word captions at chest y 0.55–0.6, white and yellow alternate, brand sticker top |
| 46.47 | **Flash** (end) |

Flashes: 1.70, 7.40, 11.00, 16.30, 33.47, 40.33, 46.47 (gaps 5.7, 3.6, 5.3, 17.2, 6.9, 6.1 s).
Blur / whip cuts without a flash: 4.83, 5.90, 9.03, 14.9, 18.2, 35.53, 42.5. Together ≈ one transition every 3.4 s.
Text pixels: white ≈ #F0F6F8, yellow ≈ #F7D42C (captions), lime ≈ #D2F71A (brand stickers / UI). No black stroke; soft glow.
Audio: I = −14.1 LUFS, TP = +0.6 dBFS (clipping), LRA 2.1 LU. Momentary loudness never drops below −28 LUFS and
silencedetect (−35 dB) finds no gap: a music bed runs under the whole voice (bass band present everywhere). SFX are
quiet: high-band peaks at transitions are only ≈ 5 dB above random moments, 0.1–0.4 s after the cut (soft whooshes);
sharp onsets cluster in the screen-recording part (UI clicks).

## Style recipe
- Cut rhythm: a transition at almost every sentence end, ≈ every 3–4 s; flash white at the big beats (≈ every 5–6 s), zoom-blur or whip cuts in between.
- Flash: 2 pure white frames, then 1–8 frames of zoom blur into the next shot. Whip/zoom-blur cuts: 3 frames, 24–48 px/frame motion.
- Zoom: after a flash the new shot pushes in fast and eases out: ≈ +25 % in 0.4 s, then a slow +5–10 % drift until the next cut. Some cuts zoom out 85–87 % into the blur. No hard 1–2 frame punches.
- Framing alternates wide (sitting, face y ≈ 0.35) and medium (face ≈ 0.25–0.4 of the height).
- Captions: mid frame next to / below the face (y 0.35–0.6), never on the face; 1–3 words, words appear one at a time (staggered), white with one yellow keyword, bold sans ≈ 6–9 % of the width, soft glow, no box.
- Sound: voice on top, continuous music bed ≈ 10–15 dB under, quiet whooshes on transitions; master ≈ −14 LUFS (peaks clip at +0.6 dBTP).

## Applied to "WhatsApp Video 2026-12-05 at 7.55.51 PM – reference style edit" (project refstyle01, copy of plqa46neugdk)
Script: `scripts/ref-edit/edit.js` (run with `node scripts/ref-edit/probe.mjs scripts/ref-edit/edit.js`), export `scripts/ref-edit/export.js`.
- Captions: look "Clean white" (Inter 600/700, lines one by one, 0.1 s pop), keyword line #F7D42C, all lines black edge 4 + dark shadow (the speaker wears a white shirt), sizes 70 / 88 (shrunk to fit 86 % width), block top at y 0.625 (chest, below the chin also when zoomed). Face zone set to x 0.3–0.7, y 0.18–0.52. Number pop removed.
- Transitions at the voice pauses: 4.66 flash, 7.65 zoom blur, 10.73 flash, 13.82 zoom blur (whip in the reference), 17.71 zoom blur, 21.19 flash, 22.30 whip right, 28.69 flash, 33.80 zoom blur, 38.80 whip left, 42.95 flash.
  - 0–21.19 s shows the person cut-out over the red backdrop, so main-track transitions are hidden there: the cut-out is split at each point; flashes = 0.2 s "Backdrop Studio white" layers on a new top track "Flashes" (0.08 / 0.1 s fades); zoom blurs = blur 0→18 + scale +0.1 keyframes over the last 0.1 s and blur 18→0 over the first 0.13 s of the next piece.
  - 21.19–46.38 s: main clip split, Effects transitions (Flash white / Zoom blur in / Whip pan, 0.2 s).
- Push-ins: after a flash 1.0 → 1.2 in 0.45 s, after a blur/whip 1.0 → 1.12 in 0.35 s (eased), held to the next cut (cut-out: scale keyframes; main: Clip.frames range running 0.6 s past the cut so it doesn't ease back). Centre zoom keeps the face in frame (chin stays at y ≈ 0.5).
- SFX: whoosh 0.2 into each flash (starts 0.35 s before), swoosh 0.2 into each blur/whip, impact 0.3 on 10.73 and 42.95 (≈ 8–10 dB under the voice before normalising).
- Person cut-outs no longer "front" (they hid chest captions); the extra 8.1–9.8 s front cut-out now sits under the backdrop.
- No music: neither the project nor a Brand kit has a music file.
- Export 1080x1920, Normalise loudness: data/exports/1e215e76823e/reference-style-edit.mp4, ebur128 I = −13.9 LUFS, TP = −1.0 dBFS.
- Open it in your own browser (the copy is in data/projects; IndexedDB is per browser): in the console on localhost:5173 run
  `const db = await import('/src/lib/db.ts'); await db.saveProject((await (await fetch('/api/projects')).json()).find((x) => x.id === 'refstyle01')); location.href = '/editor/refstyle01'`
