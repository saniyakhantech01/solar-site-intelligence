#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
python="$PWD/.venv/bin/python"
if [[ ! -x "$python" ]]; then
  echo "Missing Python environment. See README.md for backend setup."
  exit 1
fi
if [[ ! -f frontend/dist/index.html ]] || [[ -n "$(find frontend/src frontend/index.html frontend/vite.config.ts -newer frontend/dist/index.html -print -quit 2>/dev/null)" ]]; then
  echo "Building the web interface…"
  (cd frontend && VITE_API_URL=/api/v1 npm run build)
fi
cd backend
exec "$python" local_server.py
