#!/bin/bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Install Node.js from https://nodejs.org first."; exit 1; }
[ -d node_modules/peer ] || npm install --omit=dev
(sleep 1.5; xdg-open http://localhost:3000/tv.html >/dev/null 2>&1) &
node server.js
