#!/usr/bin/env bash
# Rebuild every STL and preview render from dock.scad.
# Extra arguments are passed to OpenSCAD, e.g.  ./build.sh -D hub_l=108
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p stl renders

for p in coupon carrier wedge body lid plate; do
  echo "== $p"
  openscad -o "stl/$p.stl" -D "part=\"$p\"" "$@" dock.scad
done

run() { if command -v xvfb-run >/dev/null; then xvfb-run -a "$@"; else "$@"; fi; }
r() { run openscad --colorscheme=Tomorrow -D 'part="assembly"' "$@" dock.scad; }
r -o renders/assembly.png  --imgsize=1600,1200 --camera=-380,-560,480,0,0,120 "$@"
r -o renders/dock_only.png --imgsize=1600,1000 --camera=-220,-330,260,0,0,30 -D show_laptop=false "$@"
r -o renders/back.png      --imgsize=1600,1000 --camera=160,330,200,0,10,40 -D show_laptop=false "$@"
echo "done"
