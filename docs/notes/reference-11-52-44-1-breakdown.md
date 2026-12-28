# Reference reel "WhatsApp Video 2026-12-11 at 11.52.44 AM (1)": frame-by-frame breakdown
960x720 (4:3), 29.97 fps, 51.1 s, 1529 frames. Measured with FFmpeg + numpy/scipy (backend/.venv, no OpenCV): per-frame
mean luma, grey-histogram distance and mean abs frame difference (cuts), Laplacian (blur), colour spread (saturation),
run length of equal pixels (mosaic block size), white-column spans (wipes), yellow / white text masks with scipy labelling
(line boxes, stroke width, halo colour). Key frames: `reference-11-52-44-1-keyframes.jpg`; text crops: `ref2-text-*.png`.
Scratch scripts were in /tmp/ref2 (cuts.py, meas.py, text.py, side.py).

## Timeline
| time (s) | frames | event | layout |
|---|---|---|---|
| 0.0–0.7 | 0–21 | Talking head, stacked words "So / you / got" left of the face (white + yellow) | full frame |
| 0.70 | 21–22 | **Pixelate** cut (blocks ≈ 4.5 % of width, 2 frames) | |
| 0.77–2.3 | 23–68 | Title card "INTO" → "CONTENT CREATION" (red on paper), squash-out | text-only card |
| 2.30 | 69–71 | Fade to grey, into a photo wall | |
| 2.4–5.0 | 72–151 | "How / do you / make a / video" over a photo wall; 4.6 s a tilted portrait card (≈ 31 % × 57 %, +2°) over the blurred wall | photo wall, tilted card over blurred background |
| 5.07 | 152 | **Dip to black** (1 frame) | |
| 5.1–6.4 | 153–192 | Talking head + flag sticker, "take / my / footage" | full frame |
| 6.44 | 193–194 | **Overexposed flash** (blown white + posterised, 2 frames) | |
| 6.84 | 205–211 | **Film burn** (orange → white, scratches, 7 frames, R−B up to +107) | |
| 7.1–10.5 | 212–314 | Three B-roll columns "BUSY STREETS / QUIET WATERFRONTS / AMAZING VIEWS" added one by one | tilted columns |
| 10.51 | 315–326 | **Film burn** (12 frames, white peak at 10.78) | |
| 10.9–14.1 | 327–423 | "DIFFERENT / MOODS" letters fly in; 12.5 s two tilted cards stacked on the right | full + tilted side stack |
| 14.15 | 424–426 | **Pixelate** (blocks 13 % → 3 % → 1.7 % of width, 3 frames) | |
| 14.2–16.2 | 427–485 | Talking head, "I'll show / YOU / so… / Save this VIDEO" + bookmark sticker | full frame |
| 16.18 | 485–487 | **Pixelate** (3 % blocks, 2–3 frames) | |
| 16.3–17.8 | 488–533 | "First / keep a / CONSISTENT / LOOK" | full frame |
| 17.82 | 534–535 | **White wipe** (white over the left 50 % for 2 frames, then cut) | |
| 17.9–21.5 | 536–646 | Screen recording (editor UI), one white word at y ≈ 0.8 | screen recording |
| 21.59 | 647–649 | **White wipe** (1 full white frame, then white over the right 50 % of the new shot for 2 frames) | |
| 21.7–23.4 | 650–700 | "Next… / let the / PACE CHANGE" | full frame |
| 23.36 | 700–702 | **Film burn** (3 frames) | |
| 23.5–27.9 | 703–837 | Screen recording, video card centred in a dark UI | screen recording |
| 27.96 | 838–840 | **White wipe** (full white, then right 50 % white, 3 frames) | |
| 28.0–29.4 | 841–882 | Silhouette at a window, "but… / wouldn't / want to" | full frame |
| 29.46 | 883 | Hard cut | |
| 29.5–30.6 | 884–916 | Overhead desk shot, "choices / these / explain" | full frame |
| 30.60 | 917–918 | **Overexposed flash** (2 frames) | |
| 30.7–31.6 | 919–947 | "EVERY / time" | full frame |
| 31.63 | 948–953 | **Film burn** into white, into the ChatGPT screenshot | |
| 31.8–34.4 | 954–1033 | Screenshot (white UI), one white word | screenshot full |
| 34.27–34.47 | 1028–1033 | Vertical motion smear (dark bands from top/bottom), then **dip to black** (1 frame) | |
| 34.5–35.9 | 1034–1075 | Mosaic reveal of an upload icon, fisheye/lens clip "clips" | screen recording |
| 35.9–38.4 | 1076–1152 | White screenshot panel slides in from the right (≈ 0.3 s, eases out), holds at 50 %, slides out | side by side 50/50 |
| 38.97–41.0 | 1168–1232 | Same panel again (in 0.25 s, out 0.3 s) | side by side 50/50 |
| 41.0–42.6 | 1232–1275 | Screen recording, "the / highlights" | screen recording |
| 42.58 | 1276–1280 | **Film burn** (5 frames) into the timeline | |
| 42.7–46.3 | 1281–1388 | Screen recording (timeline UI) | screen recording |
| 46.35 | 1389–1396 | **Film burn** (8 frames, white peak 1390, green tint on exit) | |
| 46.6–51.1 | 1397–1529 | Talking head close-up, single words "Comment / YOU / link / of / for / stick" | full frame |

Cuts ≈ every 1.5–3 s; 37 scene changes in 51 s. Six film burns, three pixelates, three white wipes, two overexposed
flashes, two dips to black, plus hard cuts. No zoom-blur or whip pans (unlike reference 1).

## Captions (measured)
- Place: talking head = lower half beside / below the face (y 0.5–0.9, x centre 0.3–0.5); screen recordings = one word at y ≈ 0.8–0.9, centred.
- Words: 1–2 words per line, 2–4 lines per block; lines build up word by word (each word at its spoken time) and the whole block clears at once.
- Fonts (stroke width / letter shape): bold geometric sans for the plain words (stroke ≈ 11–14 % of the cap height, Inter/Poppins 700 class); heavy **italic serif in caps** for the keyword ("CONSISTENT", "PACE CHANGE", "RECOGNISE": high-contrast serifs, Playfair Display 700 italic class); a **handwritten script** for linking words ("let the", "Three": Caveat class); condensed brush caps for labels ("STREETS").
- Colours: white #FAF8F8, yellow #F2D012 (range #E6BD10–#F8F013). No outline (the ring around white letters is the background colour); a soft dark drop shadow on white; the yellow keyword has a **strong yellow glow** (halo pixels 121/88/25 over a 60/40/33 background ≈ 2× brighter, ≈ 14 px radius on 720 high).
- Sizes (cap / x-height box, % of frame height): plain word 7–8 %, script 10 %, yellow serif keyword 12.8 % (63 % of the width for "PACE CHANGE"); on screen recordings the word is 8 % (27 % of the width).
- Case: plain words lower case, keywords ALL CAPS.
- Motion: every word enters in 3–4 frames rising from ≈ 0.3–0.5 em below with a vertical motion smear (blur) and a slight scale-down (≈ 1.2 → 1, ease-out); "let" / "the" blur-in in place over 4–5 frames. The keyword enters **letter by letter**: each letter rises and grows (≈ 0.5 → 1) with blur, ≈ 1 frame apart, ≈ 8–10 frames for an 11-letter word. No karaoke colour change; the active word does not change colour or size. No exit animation (cut with the shot / next block).

## Transitions (measured)
| type | count | frames | detail |
|---|---|---|---|
| Film burn | 6 | 3–12 (median 7, ≈ 0.25 s) | orange flare sweeps across from one side, luma 170–248, R−B up to +137, scratches; peaks at white, new shot appears out of it |
| Pixelate | 3 | 2–3 (≈ 0.1 s) | blocks up to 4–13 % of width, coarsest at the cut, then 3 % → 1.7 % on the new shot |
| White wipe | 3 | 2–5 (≈ 0.15 s) | hard-edged white panel over the left half of the old shot → full white → right half of the new shot (moves left → right) |
| Overexposed flash | 2 | 2 | blown-out white with posterised edges (close to the app's Flash white) |
| Dip to black | 2 | 1 (0.03 s) | one black frame |
| Hard cut | rest | 0 | |

## Layouts (measured, % of frame)
- Full-frame talking head (most of the reel), full-frame B-roll and full-frame screen recordings / screenshots (no letterbox: the source is 4:3).
- Tilted columns (7.1–10.5 s): three B-roll strips ≈ 38 % wide, full height + overhang, rotated ≈ −3°, +4°, −4°, overlapping by ≈ 2 % with a dark soft shadow on the edges; each column gets a label (yellow serif + white brush caps) near the bottom (y ≈ 0.8).
- Tilted side stack (12.5 s): main shot full frame behind; two cards stacked on the right, x 0.75–1.0, y 0–0.5 and 0.5–1.0, rotated ≈ +4°, shadow, no border.
- Side by side 50/50 (36–41 s): white screenshot panel on the right half (x 0.50–1.00, full height), slides in from the right in ≈ 0.3 s with ease-out, slides out the same way.
- Tilted card over a blurred background (4.6 s): portrait card ≈ 31 % × 57 % centred at (0.44, 0.5), +2°, thin dark edge, soft shadow, over a blurred photo wall.
- Photo wall / collage (2.4–5 s), fisheye lens clip (35 s) and the editor-UI screen recordings are source footage, not layouts.

## Recipes
1. **Captions "Glow serif mix"**: 2–4 words per block, 1–2 words per line, lines appear one by one at the spoken word. Plain lines Inter 700 white, soft dark shadow, ≈ 7 % of the height; the keyword line Playfair Display 700 italic, ALL CAPS, yellow #F2D012 with a yellow glow, ≈ 1.6× the plain size, letters rising in one by one (≈ 0.35 s); the third line Caveat 700 white (script). Words rise in with a blur smear in ≈ 0.13 s. No outline, no box.
2. **Transitions**: a transition at every sentence end (every 1.5–3 s): film burn (0.25–0.3 s) at the big beats, pixelate (0.12 s) and white wipe (0.15 s) in between, a 1-frame dip to black now and then; otherwise hard cuts.
3. **Layouts**: mostly full frame; for lists of three use tilted columns with a label each; to show a second picture beside the speaker use a tilted card stack on the right or a 50/50 side panel sliding in from the right; title moments as a tilted card over a blurred copy.

## Added to the app
- Styles tab → Stacked looks → **Glow serif mix** (presets/caption-looks.json): Inter 700 / Playfair Display 700 italic caps yellow + glow / Caveat 700, line In "Rise + blur" and "Letters rise" (new, shared/lineAnim.ts, also in the Animate tab).
- Effects → Transitions (main cuts and overlays): **Film burn** (0.3 s), **Pixelate** (0.15 s), **White wipe** (0.15 s), **Dip to black** (0.1 s). Overexposed flash → existing Flash white.
- Layouts panel: **Tilted columns**, **Tilted side stack**, **Tilted card on blur** (new). Reused: Side by side (size 0.5, Slide in from right) for the 50/50 panel; Full B-roll.
- Not reproduced: the photo-wall collage, the fisheye clip, brush-caps label font (no bundled brush font close enough; Caveat used), the "CONTENT CREATION" squash title, the vertical smear before the 34.5 s cut.
## Caption motion while on screen
Measured on the talking-head blocks (0–0.7, 5.1–6.4, 14.2–17.8, 21.7–23.4, 28–31.6, 46.6–51 s): yellow / white text masks
→ per-word components (scipy labelling) tracked frame to frame (centroid, box, principal-axis tilt), from the frame where
the area is stable (after the entrance) to the cut. Footage motion: 6×6 tile phase correlation on non-text tiles, fitted
as translation + zoom about the frame centre. Scripts: /tmp/ref2/hold.py, hold2.py, hold3.py.
- **The captions move with the shot.** On every clean track the text follows the footage: "Next…" 22.07–22.87 s text
  +15/−41 px/s vs footage-predicted +12/−27 px/s, text scale −25 %/s vs footage zoom −20 %/s; "CapCut" 46.93–47.23 s
  0.7/−41.6 vs −3.9/−36.6 px/s, scale +14 vs +9 %/s; 17.04–17.74 s +24/−42 vs +25/−34 px/s; 29.03–29.37 s −18/−18 vs −16/−13 px/s.
  Residual (text minus footage) ≤ 8–14 px/s (≤ 1.5–2 % of the frame per s), i.e. within the mask noise: the captions
  are in the same layer as the camera move (the edit's zoom keyframes are applied to shot + captions).
- **The camera move is an eased zoom per shot, then still**: 21.7 s zoom-out 1.00 → 0.73 in 0.6 s (ease-out), hold, a
  second step to 0.67 at 22.6–22.9 s, still from 22.9 s (< 0.03 %/frame); 46.6 s push-in +4 % at 0.17 s, +8 % at 0.33 s,
  +11 % at 0.67 s (≈ +12 % over 0.8 s, ease-out), more steps of +10–25 % at 47.6 s and 49.8 s, each ≈ 0.4–0.7 s;
  29.5–31.0 s push-in 0.78 → 1.40. Along with the zoom the frame shifts up 5–8 % of the height (zoom anchor below centre).
- **No independent float**: no sine bob (residual sd 0.2–1.3 px/frame, no periodicity), no rotation change (tilt
  drift < 2°/s, noise), no per-line / per-word parallax (all lines of a block share the zoom; residuals agree within noise).
- Handheld shake only in 5.1–6.4 s and 14.2–16.2 s (footage shift median 4.4 and 2.3 px/frame, peaks 12–18 px);
  elsewhere < 1 px/frame. The captions there are not clean enough to measure (shot full of white highlights).
- **Exit**: none. Mask area stays constant to the last frame; the block is cut with the shot or replaced by the next block.
- Built: Animate → line card → Exit & loop → Loop **Camera push** (zoom % −40…+40, Push time 0.2–3 s; default +12 % /
  0.8 s ease-out = the 46.6 s close-up) and **Drift** (direction up/down/left/right, Speed 0–80 px/s on 1080, Zoom
  −10…+10 %/s; default up 15 px/s, +3 %/s = the slow phase at 47.1–47.6 s). Both are timed from the caption start and
  scale about the frame centre, so every line of a block moves together (like the reference). Glow serif mix uses Camera
  push. "Follow footage" (captions tracking real camera shake) skipped: the app has no clip camera keyframes and no
  motion tracking, so there is nothing deterministic to follow; Float (sine) left as it was (the reference has no bob).
