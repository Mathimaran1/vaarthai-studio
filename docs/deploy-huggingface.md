# Deploy on a Hugging Face Docker Space

Checked against the Hugging Face docs (Docker Spaces, Spaces Overview) in 2026.

**Cost:** Hugging Face now needs a paid plan to create a Docker Space, even on the free "CPU Basic"
hardware (PRO for personal accounts). Free accounts can only host Static Spaces and up to 2 ZeroGPU Gradio Spaces.
The same `Dockerfile` runs on any other Docker host: `docker build -t vaarthai-hf . && docker run -p 7860:7860 vaarthai-hf`.

## Steps

1. Create an account at huggingface.co and subscribe to PRO (Settings → Billing).
2. Go to huggingface.co/new-space. Pick a name, **SDK: Docker → Blank**, hardware **CPU Basic**, visibility **Private**.
3. Get the code into the Space git repo (each push rebuilds the Space):
   ```sh
   git clone https://huggingface.co/spaces/<you>/<space> hf-space
   rsync -a --exclude-from=.dockerignore --exclude .git ./ hf-space/
   cp huggingface/README.md hf-space/README.md   # Space front-matter: sdk docker, app_port 7860
   cd hf-space && git add -A && git commit -m "Vaarthai Studio" && git push
   ```
   Git asks for a password: use an access token with write access (huggingface.co/settings/tokens).
   You can also upload the files in the Space's "Files" tab. Keep `Dockerfile` at the top level, and replace the
   Space's `README.md` with `huggingface/README.md` (not this repo's README).
   Font files (`.ttf`) and the sound effects are binary. If the push is rejected, install git-xet / git-lfs and run `git lfs track "*.ttf" "*.mp3"` before committing.
4. Space → Settings → **Variables and secrets** → New secret:
   - `GOOGLE_API_KEYS`: one or more Google AI keys, comma-separated, optionally `label:key`
     (e.g. `Main:AIza...,Backup:AIza...`). They show in Settings as "From Space secret …abcd" and can't be removed there.
   - Optional: `PEXELS_API_KEY`, `PIXABAY_API_KEY` for stock search.
5. Wait for the build (the "Building" badge turns "Running"; the first build takes several minutes).
6. Open the Space while signed in. A Private Space is only reachable by you and collaborators (others get 404).

Optional "Remove background": add a Variable `INSTALL_REMBG` = `1` (variables are passed as build args). The image gets much bigger and the model (~170 MB) downloads on first use.

## Limits

- **Files are lost on restart.** Uploads, exports and Settings keys added in the app are deleted when the Space restarts,
  rebuilds or wakes from sleep. Projects stay in your browser, but their media must be uploaded again. Download each export when it's done.
  A Hugging Face storage bucket mounted at `/data` is used automatically if attached (paid).
- **Sleeps when idle.** Free hardware stops after a period without use; the next visit starts it again (slow first load).
- **CPU Basic is 2 vCPU / 16 GB RAM / 50 GB disk.** 1080p exports are slow; 4K exports take a very long time. Prefer 720p or 1080p.
- **Upload size:** the app's own limits apply (500 MB, 10 minutes; `VAARTHAI_MAX_BYTES`, `VAARTHAI_MAX_SECONDS`).
  The Hugging Face docs don't list a request-size limit for Docker Spaces, so very large uploads may still fail on a slow connection.
- Outgoing requests are only allowed on ports 80, 443 and 8080 (Google and stock APIs use 443).

## Environment variables

| Variable | Default in the image | Meaning |
|---|---|---|
| `HOST` / `PORT` | `0.0.0.0` / `7860` | Server address (local `npm start`: `127.0.0.1` / `8000`) |
| `VAARTHAI_DATA_DIR` | `/data` if writable, else `/home/user/app/data` | Uploads, exports, settings |
| `VAARTHAI_EPHEMERAL` | `1` | Shows the "Online demo" banner on Home and Editor |
| `GOOGLE_API_KEYS`, `PEXELS_API_KEY`, `PIXABAY_API_KEY` | not set | Keys from Space secrets (never logged or sent to the browser) |
