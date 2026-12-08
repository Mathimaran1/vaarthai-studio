# Vaarthai Studio

A free, local caption editor for Tamil creators. Upload a video, paste your script or upload a caption file (.srt, .vtt, .txt), time it with **Tap to sync**, then drag and style the captions on the video and export an MP4 in 720p, 1080p or 4K with the captions burned in.

Everything runs on your computer with free, open-source tools (**FFmpeg + libass** for export). There is no speech recognition, no AI model to download, no paid API and no cloud.

---

## 1. Install the prerequisites (once)

| Tool | Windows | macOS | Linux (Ubuntu/Debian) |
|---|---|---|---|
| **Python 3.10+** | [python.org](https://www.python.org/downloads/). Tick "Add to PATH". | `brew install python` | `sudo apt install python3 python3-venv python3-pip` |
| **Node.js 18+** | [nodejs.org](https://nodejs.org) (LTS) | `brew install node` | [nodejs.org](https://nodejs.org) or `nvm install --lts` |
| **FFmpeg** (with libass) | `winget install Gyan.FFmpeg` | `brew install ffmpeg` | `sudo apt install ffmpeg` |

## 2. Set up the project (once)

```bash
npm install        # installs the root start script (concurrently)
npm run setup      # creates backend/.venv, installs Python deps, downloads the 18 caption fonts, installs frontend deps
```

## 3. Run

```bash
npm run dev        # starts backend (http://127.0.0.1:8000) + frontend (http://localhost:5173)
```

Open **http://localhost:5173**. The Home screen shows a setup check for FFmpeg.

To run without the dev server, use `npm run build`, then `npm start`, then open http://127.0.0.1:8000.

## Options (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `FFMPEG_BIN` / `FFPROBE_BIN` | `ffmpeg` / `ffprobe` | path to FFmpeg if it is not on PATH |
| `VAARTHAI_MAX_SECONDS` / `VAARTHAI_MAX_BYTES` | 600 / 500 MB | upload limits |

## Tests

```bash
npm test           # frontend (vitest) + backend (pytest, includes a real FFmpeg upload → export run)
```

## Captions

Captions panel → **Paste text** or **Upload file**:

* **.srt / .vtt** keep their own times.
* **Plain text** (paste or .txt): one line = one caption; ` / ` or `|` inside a line makes a line break in the caption. You then choose **Tap to sync** (the video plays; press Space when each line starts, Backspace to go back a line, Esc to cancel, 0.75x or 1x speed) or **Spread evenly** (between a start and end time).
* If the project already has captions you are asked **Replace existing captions?** (one Ctrl+Z undoes it).
* Word-by-word highlight timing is spread over each caption by word length. Captions always stay inside the video.

## Premium caption styles

Styles → **Premium**: Spotlight, Editorial, Hype, Karaoke sweep, Glass card, Duo tone, Neon and Golden gradient. One canvas renderer (`shared/captionRenderer.ts`) draws them in the editor and, through Node (`render/`, `@napi-rs/canvas`), in the exported video, so the export looks the same as the preview. In the Export dialog, choose **Best quality** for these styles or **Fast export (simple styles)**.

- Samples: `npm run samples` writes 4-second clips to `docs/style-samples/`.
- Node.js 18+ is required for premium export (`npm run setup` installs `render/` dependencies and the premium fonts).

## Storytelling reels

Build reels with B-roll, text and motion, not just captions:

* **Overlays**: drag a photo or video from Media onto the timeline (dashed strip = new overlay track). Move and resize it on the video.
* **Layouts** tab: Full B-roll, Split top/bottom (straight, wave or torn divider), Side by side, PiP card, PiP circle, 3-way split, Grid 2×2, Frame card and Circle reveal. Select an overlay to change its split position or PiP size (and move a PiP to a corner), and **Save layout** to reuse it from **My layouts** in any project.
* **Text behind person** (**Behind** tab, or *Put behind person…* on a selected text layer): cuts the speaker out of the main video for a time range (offline, full resolution and frame rate, so it stays sharp in 4K; about 1–2 s per frame on a CPU). Text layers and Premium captions in that range then sit behind the person.
* **Text** tab → Text templates: Hook stack, Big number, Keyword title, Lower-third badge, End card, Headline card. Set your handle and logo in **Settings → My brand**.
* **Keyframes**: in Properties, click ◇ next to a property to animate it; Motion presets (Ken Burns, pans, punch zoom) do it for you.
* **Effects** tab: transitions (drag onto a cut or an overlay edge), effects, adjustment layers. **Speed** (0.25–4×, keeps pitch) is in a clip's Properties.
* **Sounds** tab: free CC0 sound effects, plus **Add auto SFX** on cuts, transitions and text.
* **Media → B-roll**: add B-roll at the playhead, suggest B-roll moments, and optional free stock search (Pexels / Pixabay key in Settings → Stock media).

The editor preview and the export use the same compositor (`shared/compositor.ts`), so what you see is what you get. Export needs Node.js 18+ (`npm run setup`). Sample: `backend/.venv/bin/python scripts/make_storytelling_sample.py` → `docs/samples/storytelling.mp4`.

## Overlays (logos, stickers, green screen)

Drop any of these on an overlay track: **JPG, PNG, WebP** (transparency kept), **animated GIF / WebP** (loops), **MP4, MOV, MKV, WebM**. Transparent video works with **WebM VP9 alpha** and **MOV ProRes 4444**. Overlay sound starts muted; unmute it in Properties.

Select an overlay to get: flip, crop (handles on the video), opacity, blend mode, masks (circle, rounded, heart, star, wave; feather; invert), border and shadow, **chroma key** with an eyedropper, **Remove background** for photos (runs locally with rembg; the first use downloads about 170 MB), and for videos speed, freeze frame, reverse and loop.

Samples: `backend/.venv/bin/python scripts/make_overlay_sample.py` → `docs/samples/overlays.mp4`.

## Your own fonts

In the editor, select a caption → Font → **Import font (.ttf / .otf)**. The font is saved in `backend/fonts` and used for both the preview and the export. Variable fonts are frozen to a bold weight automatically. Remove a font with the × next to it under "My fonts".

## Screenshots

`node scripts/screens.mjs <label>` (with `npm run dev` running) saves editor screenshots at 1366×768 and 1920×1080 to `docs/screens/`. It uses Playwright with your installed Chrome.

## Where things are stored

* `data/uploads`: original files you uploaded
* `data/previews`: 540p preview copies, thumbnails and waveforms
* `data/exports`: rendered MP4s plus .srt/.txt files
* `data/projects`: backup copies of projects (the main copy autosaves in the browser's IndexedDB)

## Keyboard shortcuts

Space plays or pauses. S splits. Delete removes the selection. C adds a caption. Ctrl+Z undoes and Ctrl+Shift+Z redoes. Arrow keys nudge the selected caption. Ctrl+F opens Find & replace and Ctrl+E opens Export. Double-click a caption on the video to edit it.

## Project layout

```
frontend/  React + Vite + TS + Tailwind, zustand + zundo (undo/redo), idb-keyval autosave
  src/pages        Home, Upload, Editor, Settings
  src/components   TopBar, ToolRail, CaptionsPanel, MediaPanel, Player, CaptionOverlay, PropertiesPanel,
                   Timeline, ExportDialog, FindReplaceDialog, ShortcutsDialog, StylePanels, ui
  src/store        projectStore (undo/redo), settingsStore, editorStore
  src/lib          parseCaptions, api, time, projectOps, layerOps, previewSources, presets, editorActions, db, peaks
shared/    TypeScript used by both the browser and Node: captionRenderer, premiumPresets,
           layers (data model, keyframes), compositor, fx (effects/transitions), textTemplates
render/    Node renderer for export: overlay.ts (premium captions), compose.ts (full compositor)
assets/    premium fonts, sfx (CC0 sound pack)
backend/   FastAPI
  routers/   system (check, jobs, project backups), media, export, fonts, storytelling (sfx, B-roll, stock)
  services/  ass_builder, ffmpeg_service, media_store, timeline, storytelling_hints, anim, fonts
data/      uploads, previews, exports, projects, cache
```
