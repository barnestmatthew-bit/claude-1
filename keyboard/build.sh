#!/usr/bin/env bash
# Build all three keyboard options: STLs and preview renders.
set -euo pipefail
cd "$(dirname "$0")"
run() { if command -v xvfb-run >/dev/null; then xvfb-run -a "$@"; else "$@"; fi; }
opt() {  # name layout lights parts...
  local name=$1 lay=$2 li=$3; shift 3
  mkdir -p "stl/$name" renders
  for p in "$@"; do
    echo "== $name $p"
    openscad -o "stl/$name/$p.stl" -D "layout=\"$lay\"" -D "lights=$li" -D "part=\"$p\"" mech.scad
  done
  render_opt "$name" "$lay" "$li"
}
render_opt() {  # name layout lights
  local cam=152,-45,12,50,0,14,480
  [ "$2" = full ] && cam=214,-60,12,50,0,14,640
  run openscad -o "renders/$1.png" --imgsize=1600,900 --colorscheme=Tomorrow \
    --camera=$cam -D "layout=\"$2\"" -D "lights=$3" mech.scad
}
if [ "${1:-}" = C ]; then
  opt C-65-glow 65 true top_left top_right cover_left cover_right ring_left ring_right; exit
fi
if [ "${1:-}" = renders ]; then
  render_opt A-full full false; render_opt B-65 65 false; render_opt C-65-glow 65 true; exit
fi
opt A-full    full false top_left top_right cover_left cover_right caps_1 caps_2 sliders feet keys
opt B-65      65   false top_left top_right cover_left cover_right caps_1 sliders feet keys
opt C-65-glow 65   true  top_left top_right cover_left cover_right ring_left ring_right
echo done
