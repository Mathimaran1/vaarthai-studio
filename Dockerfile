# Vaarthai Studio: one container (FastAPI + built frontend + Node export renderer + FFmpeg).
# Built for a Hugging Face Docker Space (port 7860, user id 1000) but runs on any Docker host:
#   docker build -t vaarthai-hf . && docker run -p 7860:7860 vaarthai-hf
# Optional "Remove background": docker build --build-arg INSTALL_REMBG=1 ...

# ---- 1. Frontend build + export renderer packages (Node 22: render/*.ts runs with built-in type stripping) ----
FROM node:22-bookworm-slim AS web
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json frontend/
RUN npm --prefix frontend ci --no-audit --no-fund
COPY render/package.json render/package-lock.json render/
RUN npm --prefix render ci --omit=dev --no-audit --no-fund
COPY shared/ shared/
COPY presets/ presets/
COPY frontend/ frontend/
RUN npm --prefix frontend run build

# ---- 2. Runtime ----
FROM python:3.11-slim-bookworm
ARG INSTALL_REMBG=0

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fontconfig ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=web /usr/local/bin/node /usr/local/bin/node

RUN useradd -m -u 1000 user \
 && mkdir -p /data && chmod 777 /data
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HOST=0.0.0.0 \
    PORT=7860 \
    VAARTHAI_EPHEMERAL=1
WORKDIR /home/user/app

COPY --chown=user backend/requirements.txt backend/requirements.txt
# rembg / onnxruntime are heavy and optional; yt-dlp is only for a local study script.
RUN if [ "$INSTALL_REMBG" = "1" ]; then grep -v -E '^yt-dlp' backend/requirements.txt > /tmp/req.txt; \
    else grep -v -E '^(rembg|onnxruntime|yt-dlp)' backend/requirements.txt > /tmp/req.txt; fi \
 && pip install --user --no-cache-dir -r /tmp/req.txt

COPY --chown=user backend/ backend/
COPY --chown=user shared/ shared/
COPY --chown=user presets/ presets/
COPY --chown=user render/ render/
COPY --chown=user assets/ assets/
COPY --chown=user scripts/docker-start.sh scripts/docker-start.sh
COPY --chown=user --from=web /src/render/node_modules render/node_modules
COPY --chown=user --from=web /src/frontend/dist frontend/dist

EXPOSE 7860
CMD ["sh", "scripts/docker-start.sh"]
