# Builds index.html from body.html plus the Atlas tokens and components.
import sys, pathlib
sk = pathlib.Path(sys.argv[1])
here = pathlib.Path(__file__).parent
tokens = (sk / "dist/tokens.css").read_text()
ui = (sk / "components/atlas-ui.css").read_text()
body = (here / "body.html").read_text()
css = """
html,body{margin:0;background:var(--c-bg);color:var(--c-text);font:16px/1.55 var(--font-sans)}
*{box-sizing:border-box;min-width:0}
body{overflow-x:clip}
.band{padding:clamp(24px,4vw,56px) max(5vw,16px);max-width:1240px;margin:0 auto}
.top{padding-bottom:8px}
h1{font:400 clamp(32px,5vw,52px)/1.05 var(--font-display);letter-spacing:-.02em;margin:10px 0 12px}
h2{font:600 22px/1.2 var(--font-sans);margin:0 0 14px}
.lede{max-width:62ch;color:var(--c-muted);margin:0 0 22px;font-size:17px}
.a-seg button{min-height:44px;font:500 15px var(--font-sans);cursor:pointer}
.stage{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:28px;align-items:start;padding-top:8px}
@media(max-width:860px){.stage{grid-template-columns:minmax(0,1fr)}}
.shot{margin:0;padding:0;overflow:hidden;background:#f8f8f8}
.shot img{display:block;width:100%;height:auto}
.shot figcaption{padding:12px 18px;font-size:14px;color:var(--c-muted);background:var(--c-surface)}
.a-hero{color:var(--c-text)}
.what{margin:8px 0 18px;color:var(--c-muted)}
.tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.a-stat__value.small{font-size:22px}
.gives{margin-top:16px;font-size:15px}
.bars{display:grid;gap:22px}
.metric h3{font:600 15px var(--font-sans);margin:0 0 8px}
.row{display:grid;grid-template-columns:7.5em minmax(0,1fr) 6.5em;gap:12px;align-items:center;margin:6px 0;font-size:14px}
.track{height:14px;background:var(--c-surface-2);border-radius:999px;overflow:hidden}
.fill{height:100%;background:var(--c-muted);border-radius:999px}
.row.on .fill{background:var(--c-accent)}
.row.on{font-weight:600}
.val{text-align:right;font-variant-numeric:tabular-nums}
.note{font-size:14px;color:var(--c-muted);margin-top:18px}
.split{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
@media(max-width:760px){.split{grid-template-columns:minmax(0,1fr)}}
.split ul{margin:0;padding-left:20px}.split li{margin:6px 0}
.steps{padding-left:22px;max-width:70ch}.steps li{margin:8px 0}
"""
js = r"""
{
const O = {
  full: {img:"A-full.png", keys:108, sw:"110", cost:"$30–45", lo:30, hi:45, size:"445 × 147 mm", w:445, files:9,
    what:"Everything the MK270 has: number pad, F-keys, arrows and 7 media keys.",
    gives:"nothing.", cap:"A · Full size: cream case, pink modifiers"},
  "65": {img:"B-65.png", keys:68, sw:"70", cost:"$25–35", lo:25, hi:35, size:"321 × 123 mm", w:321, files:8,
    what:"Letters, numbers and arrows, plus a right-hand column of `, vol+, vol− and play.",
    gives:"F-keys, number pad and Print Screen. The free Karabiner-Elements app can bring F-keys back on a Caps Lock layer.",
    cap:"B · 65%: compact, with more room for the mouse"},
  glow: {img:"C-65-glow.png", keys:68, sw:"70", cost:"$30–43", lo:30, hi:43, size:"321 × 123 mm", w:321, files:10,
    what:"The 65% with a translucent ring under the case. A USB LED strip inside makes the whole edge glow.",
    gives:"the same as B. The light needs one USB cable to the dock, but the keys stay wireless.",
    cap:"C · 65% + glow (the ring is shown unlit here)"}
};
const $ = id => document.getElementById(id);
const order = ["full","65","glow"], names = {full:"A · Full", "65":"B · 65%", glow:"C · Glow"};
function bars(sel){
  const m = [["Keys", k=>O[k].keys, 108, v=>v],
             ["Parts cost, upper estimate", k=>O[k].hi, 45, v=>"$"+v],
             ["Case width", k=>O[k].w, 445, v=>v+" mm"]];
  $("bars").innerHTML = m.map(([t,f,max,fmt]) => `<div class="metric"><h3>${t}</h3>${order.map(k =>
    `<div class="row${k===sel?" on":""}"><span>${names[k]}</span><div class="track"><div class="fill" style="width:${f(k)/max*100}%"></div></div><span class="val">${fmt(f(k))}</span></div>`).join("")}</div>`).join("");
}
function show(k){
  if(!O[k]) k = "65";
  const o = O[k];
  $("pic").src = o.img; $("pic").alt = o.cap;
  $("cap").textContent = o.cap; $("keys").textContent = o.keys;
  $("what").textContent = o.what; $("sw").textContent = o.sw;
  $("cost").textContent = o.cost; $("size").textContent = o.size;
  $("files").textContent = o.files; $("gives").textContent = o.gives;
  document.querySelectorAll("#seg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.k===k));
  bars(k);
}
document.querySelectorAll("#seg button").forEach(b => b.addEventListener("click", () => {
  history.replaceState(null, "", "#" + b.dataset.k); show(b.dataset.k);
}));
addEventListener("hashchange", () => show(location.hash.slice(1)));
show(location.hash.slice(1) || "65");
}
"""
html = f"""<!DOCTYPE html>
<html lang="en" data-palette="clay">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Keyboard options</title>
<meta name="claude:search" content="A comparison page for three 3D-printed mechanical keyboard designs: full size, 65 percent, and 65 percent with an edge glow. Switch between options to see a render, key count, parts cost, case size and what each gives up, with bar comparisons below. A buyer's-guide style product comparison in cream and pink.">
<style>
{tokens}
{ui}
:root{{color-scheme:light}}
{css}
</style>
</head>
<body>
{body}
<script>{js}</script>
</body>
</html>
"""
(here / "index.html").write_text(html)
print("ok", len(html))
