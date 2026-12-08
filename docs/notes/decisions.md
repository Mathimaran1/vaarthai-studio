# Decisions and known limits


- **Main video track is "magnetic"**: clips always play back to back from 0. Reordering or trimming re-packs the track. Captions follow the clip they start in: they move with it, get clamped when it is trimmed, and are removed when the clip is deleted. A delete can be undone.
- **Caption font size** is in export px on a 1080-wide (9:16, 1:1) or 1920-wide (16:9) frame. The preview scales by frame width ÷ that width. The export multiplies by each font's libass metric ratio, because libass sizes text by winAscent+winDescent while CSS sizes by the em square.
- **Fonts are single static files.** Variable fonts are frozen to one heavy weight by `scripts/fetch_fonts.py` (fontTools), so the Bold toggle was replaced by "weight comes with the font" (Italic still works). The ASS Bold flag follows the file's own weight, so libass never fakes bold.
- **Boxed styles with mixed fonts:** a Latin-only boxed style (e.g. Box) on Tamil text draws one background box per font run. Use a Tamil style (e.g. "Tamil Box") for Tamil script.
- **Word highlight in the export**: ASS can't draw a rounded box behind one word. The export draws the current word with dark text and a thick outline in the highlight colour, which looks like the preview's pill. It uses one ASS event per word.
- **Auto-wrap in the export** is done manually: average glyph width per font, measured in Chrome, plus `WrapStyle: 2`, so `maxWidth` is respected. The browser preview wraps on real glyph widths, so line breaks can differ slightly on edge cases. Manual `\n` breaks always match.
- **Keyword highlight** uses an extra optional field, `Word.emphasis` (mirrored in Pydantic). The word is drawn in the highlight colour.
- **Fonts** (Poppins ExtraBold, Anton, Montserrat, Inter; all OFL) are downloaded into `backend/fonts` and served at `/fonts`, so the preview works offline. Some libass builds prefer fontconfig over `fontsdir`, so export also passes a generated `FONTCONFIG_FILE` that includes `backend/fonts`. Without it, libass fell back to DejaVu.
- **faster-whisper + PyAV**: the installed PyAV version breaks faster-whisper's own audio decoder. We always pass our own 16 kHz WAV, so it is read with `wave` + numpy and handed to faster-whisper as an array. This avoids PyAV completely.
- **Ollama not running**: Generate still works. It falls back to a rule-based Tamil-script → Tanglish transliterator that follows the spelling-style settings and the word list, and shows a warning with "Try again". English words that Whisper wrote in Tamil script are not respelled in this mode. Keyword highlight, emoji and the Tamil-script toggle need Ollama, and show a friendly error.
- **Missing LLM items**: if the LLM drops or garbles an id, only that segment falls back to the rule-based text. Timings never go through the LLM.
- **"Sync timing to audio"** aligns against the Whisper transcript cached from a previous Generate on the same timeline (difflib). Otherwise it spreads lines over Silero VAD speech regions, with FFmpeg silencedetect as the fallback.
- **Upload "No speech found"** comes from a VAD check after the upload. The project is still created, and the action opens the editor on the Paste tab.
- **Too-long videos**: the client warns before uploading. "Use first 10 minutes" uploads the file, then calls `POST /api/media/{id}/truncate` (stream copy).
- **Preview quality** 540p/720p/Original is chosen per upload (`previewHeight`). Videos already at or below that height skip the proxy.
- **Projects** live in IndexedDB: autosave 1 s after the last change, and a flush on unload. A backup copy is also PUT to `data/projects`.
- **Typing in the caption text boxes** groups into one undo step per focus session.
- **Export dialog** can't be closed while rendering. Use "Cancel export", which kills FFmpeg.
- **Model download**: on some networks the Hugging Face client hangs mid-file (Xet/CDN). The app downloads the Whisper model itself into `backend/models/` with HTTP Range resume and retries on stalls (20 s read timeout). It gives up after 5 minutes with no progress and shows "press Create again; it continues". It also accepts a model already in the HF cache.
- **Player zoom** percentages are relative to Fit (100% = fit size when chosen); Space+drag pans only when zoomed.
- **Track hide/mute/lock** are stored in `project.tracks`. Hidden captions are not burned in, a muted video drops its original audio, muted music is skipped, and a hidden video exports as the background colour.
- **Out/Loop animations** and **keyword colour**, **bold/italic** are new optional style fields, mirrored in Pydantic and in the ASS export.
- **Trim button** was removed from the timeline toolbar (the CapCut layout has split/delete). Trimming is done by dragging clip edges; `trimAtPlayhead` is still in the code.
- **Trim button (old)**: cuts the selected item at the playhead and keeps the longer side.

- **Storytelling data model**: `project.layers` / `layerTracks` / `markers` (plain JSON, shapes in `shared/layers.ts`; Pydantic keeps them as dicts). Main clips gain optional `speed`, `effects`, `transitionIn`. Old projects load unchanged.
- **Main track stays magnetic**: a transition overlaps the two clips around the cut (half before, half after) instead of shortening the timeline.
- **Preview clock**: the timeline clock (`performance.now`) drives playback now; every `<video>` follows it (re-seek when more than 0.3 s off). Overlays, speed changes and transitions stay in step that way. Before, the main video drove the clock.
- **Visual layers may run past the main video** (e.g. an end card). The export length is the longer of the two.
- **Overlay tracks**: "Overlay 1" is the lowest. New overlay tracks go on top. Text tracks are always above captions in the list and are drawn last.

- **Overlay defaults**: transparent or animated media is added at half the frame width with its own aspect ratio (a logo stays a logo). Other media fills the frame like B-roll.
- **Looping/frozen overlays**: trimming changes only their length, not the source range.
- **Dev-only test hook**: `window.__vs` (project + editor stores) exists only under `vite dev` and is used by the check scripts. Production builds don't include it.
- **Time with Google (first optional cloud feature)**: off until the user saves their own Google AI Studio key in Settings (stored in data/settings.json, mode 600; the API only says `hasKey`). Only the timeline audio (16 kHz mono FLAC, ≤ 4.5 min chunks, inline base64) goes to `gemini-3.5-transcribe` `generateContent` with `audioTranscriptionConfig.wordTimestamp`; requests are spaced for the free tier (3 RPM, 10K TPM). Tamil isn't a listed locale, so language is auto-detected and Tamil-script output is transliterated before the DP word match (`services/word_align.py`). The user's text and lines are never changed; below 40 % matched words the times follow Google's speech by word count, with a warning.

## Not verified in this environment / known limits
- **Time with Google** was built and tested with mocked HTTP only (no key on this machine); the real response shape follows the docs' JSON sample.

- **Remove background** quality depends on the photo. u2net is a general model: hair and fine edges can be rough. The first run needs internet to download the model.

- **Stock search** was tested with mocked Pexels/Pixabay responses (no API keys on this machine).
- **Key phrases with a real LLM** were not run (Ollama isn't installed). The heuristic fallback is tested.
- **Preview of many 1080p overlays** at once depends on the browser's video decoding. Use 540p previews (default) for smooth playback.

- **Ollama** isn't installed on the build machine. The LLM path is covered by a fake-Ollama unit test, not a real model run.
- **Whisper on real Tamil speech** wasn't run: no speech sample was available offline. Model load, VAD and the full pipeline were run with `tiny` on test audio, and with the demo transcript. The default `medium` model downloads on first use.
- Browser preview line breaks can differ slightly from the export (see Decisions).
- The music volume slider goes to 150%. The browser preview caps at 100%; the export applies the full value.
