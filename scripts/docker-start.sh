#!/bin/sh
# Container start (Dockerfile CMD): same server as `npm start` (run-backend.mjs --prod), on HOST:PORT.
# Data folder: VAARTHAI_DATA_DIR if set, else /data when writable (HF storage bucket), else ./data.
set -e
if [ -z "$VAARTHAI_DATA_DIR" ]; then
  if [ -d /data ] && [ -w /data ]; then VAARTHAI_DATA_DIR=/data; else VAARTHAI_DATA_DIR="$HOME/app/data"; fi
fi
export VAARTHAI_DATA_DIR
mkdir -p "$VAARTHAI_DATA_DIR"
cd "$(dirname "$0")/../backend"
exec python -m uvicorn main:app --host "${HOST:-0.0.0.0}" --port "${PORT:-7860}" --timeout-graceful-shutdown 3
