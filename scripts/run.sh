#!/usr/bin/env bash
# Serves the site on http://localhost:8090. Author: Youssouf SAOULI
cd "$(dirname "$0")/.." || exit 1
PY=$(command -v python3 || command -v python || true)
[ -z "$PY" ] && { echo "Python 3 is required: https://www.python.org/downloads/"; exit 1; }
exec "$PY" scripts/serve.py "$@"
