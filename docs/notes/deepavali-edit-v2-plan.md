# "deepavali edit v2" (duplicate of "deepavali edit"): fixes for the frame-by-frame review

1. Captions: one size for all 44 (Spotlight 5.7 % of width, maxWidth 0.9; the longest caption, 33, fits two lines without shrinking); no moving word pill, yellow keyword colour only on the 12 keyword captions.
2. Hook 0–3 s at full template size (scale 1.05) in the band above her head.
3. Tip cards: big red number (hook line style, no count-up) + 1–2 yellow keyword lines at one exact size (7.2 % of width), 2.5 s from each tip's first word.
4. End card (captions 42–44): yellow "Comment “Diwali”", white "for a screening appointment", dark disclaimer line, all above her head; no dim, no badge.
5. Zoom cause: the v1 zooms rendered (SSIM 0.93 vs the 108 % frame) but 100→108 % over 3–7 s is ~1 %/s, too slow to see. v2: instant 115 % punch-ins held 2.5–4 s, 7 of them, 5–10 s apart, never under cards.
6. Audio cause: export mixed with amix (divides by the inputs still playing) then ×N, so the voice rose up to +14 dB after the SFX ended. Fixed in ffmpeg_service (normalize=0, plain sum).
7. SFX: pop (hook), whoosh (tips 1 and 5), ding (end card), 0.35 each. B-roll and music skipped: no stock key, no music library.
8. Checks: integrated loudness equal to the source; tip/end frames above the head; captions below the hands; cover at 1.5 s.
