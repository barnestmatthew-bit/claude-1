#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Couch Clash needs Node.js. Opening the download page..."
  echo "  Install the LTS version, then double-click this file again."
  open https://nodejs.org/en/download
  read -p "Press Enter to close."
  exit 1
fi
[ -d node_modules/peer ] || npm install --omit=dev
(sleep 1.5; open http://localhost:3000/tv.html) &
node server.js
