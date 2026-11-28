// Chroma Clash card faces, shared by the TV and the phones.
// Card faces for Chroma Clash, drawn with HTML + inline SVG. Shared by the browser client
// and the Couch Clash phone controller. No images, no fonts to load.

export const HUES = { ember: '#ff6a3d', tide: '#13a3b9', bloom: '#d9388b', moss: '#7bb02c' };
export const HUE_NAMES = { ember: 'Ember', tide: 'Tide', bloom: 'Bloom', moss: 'Moss' };

const GEM = `<svg viewBox="-50 -50 100 100" aria-hidden="true"><path d="M0-40L34 0 0 40-34 0Z" fill="#fff" opacity=".15"/>
<path d="M0-34L0 0-28 0Z" fill="${HUES.ember}"/><path d="M0-34L28 0 0 0Z" fill="${HUES.tide}"/>
<path d="M0 34L28 0 0 0Z" fill="${HUES.moss}"/><path d="M0 34L-28 0 0 0Z" fill="${HUES.bloom}"/>
<path d="M0-34L28 0 0 34-28 0Z" fill="none" stroke="#fff" stroke-width="3"/><path d="M-12-14L0-34" stroke="#fff" stroke-width="2" opacity=".7"/></svg>`;
const BLOCK = `<svg viewBox="-50 -50 100 100" aria-hidden="true"><g fill="currentColor">
<rect x="-34" y="-26" width="32" height="14" rx="3"/><rect x="2" y="-26" width="32" height="14" rx="3"/>
<rect x="-34" y="-7" width="14" height="14" rx="3"/><rect x="-16" y="-7" width="32" height="14" rx="3"/><rect x="20" y="-7" width="14" height="14" rx="3"/>
<rect x="-34" y="12" width="32" height="14" rx="3"/><rect x="2" y="12" width="32" height="14" rx="3"/></g></svg>`;
const FLIP = `<svg viewBox="-50 -50 100 100" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round">
<path d="M-28 -6 A28 28 0 0 1 22 -18"/><path d="M28 6 A28 28 0 0 1 -22 18"/></g>
<path d="M30-30L32-8 12-14Z M-30 30L-32 8-12 14Z" fill="currentColor"/></svg>`;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function face(card) {
  switch (card.kind) {
    case 'number': return { mark: String(card.value), big: `<b class="cc-num">${card.value}</b>` };
    case 'block': return { mark: 'B', big: BLOCK };
    case 'flip': return { mark: 'F', big: FLIP };
    case 'plus2': return { mark: '+2', big: '<b class="cc-num cc-plus">+2</b>' };
    case 'prism': return { mark: '', big: GEM };
    case 'prism4': return { mark: '+4', big: `${GEM}<b class="cc-num cc-plus cc-over">+4</b>` };
    default: return { mark: '?', big: '?' };
  }
}

export function cardName(card) {
  const n = { number: card.value, block: 'Block', flip: 'Flip', plus2: '+2', prism: 'Prism', prism4: 'Prism +4' }[card.kind];
  return card.color ? `${HUE_NAMES[card.color]} ${n}` : String(n);
}

// extra: class names to add ('playable', 'dim', 'land', ...). chosen: color picked for a Prism on the pile.
export function cardHTML(card, { extra = '', chosen = null, button = false } = {}) {
  const f = face(card);
  const hue = card.color ? `c-${card.color}` : 'c-wild';
  const tint = chosen ? ` style="--pick:${HUES[chosen]}"` : '';
  const tag = button ? 'button' : 'div';
  const attrs = button ? ` type="button" data-card="${esc(card.id)}" aria-label="${esc(cardName(card))}"` : ` aria-label="${esc(cardName(card))}"`;
  return `<${tag} class="cc-card ${hue} k-${card.kind} ${chosen ? 'picked' : ''} ${extra}"${attrs}${tint}>`
    + `<span class="cc-corner tl">${f.mark}</span><span class="cc-hex">${f.big}</span><span class="cc-corner br">${f.mark}</span></${tag}>`;
}

export function backHTML(extra = '') {
  return `<div class="cc-card cc-back ${extra}" aria-hidden="true"><span class="cc-hex"><b>CC</b></span></div>`;
}

export const CARD_CSS = `
.cc-card{--w:72px;position:relative;width:var(--w);aspect-ratio:5/7.4;border-radius:calc(var(--w)*.13);flex:none;display:block;padding:0;border:0;font:inherit;color:#1a1530;
 background:linear-gradient(160deg,color-mix(in srgb,var(--hue) 82%,#fff) 0%,var(--hue) 45%,color-mix(in srgb,var(--hue) 70%,#000) 100%);
 box-shadow:0 2px 0 rgba(0,0,0,.25),0 6px 14px rgba(0,0,0,.35),inset 0 0 0 calc(var(--w)*.045) rgba(255,255,255,.92);
 transition:transform .18s ease,box-shadow .18s ease,filter .18s ease;user-select:none;-webkit-user-select:none}
.cc-card.c-ember{--hue:${HUES.ember}}.cc-card.c-tide{--hue:${HUES.tide}}.cc-card.c-bloom{--hue:${HUES.bloom}}.cc-card.c-moss{--hue:${HUES.moss}}
.cc-card.c-wild{--hue:#2a2450;background:conic-gradient(from 45deg,${HUES.ember} 0 25%,${HUES.tide} 0 50%,${HUES.moss} 0 75%,${HUES.bloom} 0)}
.cc-card.c-wild.picked{background:conic-gradient(from 45deg,var(--pick) 0 25%,#2a2450 0 30%,var(--pick) 0 50%,#2a2450 0 55%,var(--pick) 0 75%,#2a2450 0 80%,var(--pick) 0)}
.cc-hex{position:absolute;inset:18% 12%;display:grid;place-items:center;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);
 background:rgba(255,255,255,.88);color:color-mix(in srgb,var(--hue) 55%,#140f2a)}
.cc-card.c-wild .cc-hex{background:#1a1530;color:#fff}
.cc-hex svg{width:78%;height:78%;grid-area:1/1}
.cc-num{grid-area:1/1;font-weight:900;font-size:calc(var(--w)*.52);line-height:1;letter-spacing:-.04em;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
.cc-plus{font-size:calc(var(--w)*.4)}
.cc-over{align-self:end;font-size:calc(var(--w)*.26);color:#fff;text-shadow:0 1px 3px #000;margin-bottom:-4%}
.cc-corner{position:absolute;font-weight:900;font-size:calc(var(--w)*.2);line-height:1;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.45);font-family:system-ui,sans-serif}
.cc-corner.tl{left:10%;top:6%}.cc-corner.br{right:10%;bottom:6%;transform:rotate(180deg)}
.cc-back{--hue:#2b2560;background:repeating-linear-gradient(60deg,#2b2560 0 8px,#241f52 8px 16px);box-shadow:0 2px 0 rgba(0,0,0,.3),0 4px 10px rgba(0,0,0,.3),inset 0 0 0 calc(var(--w)*.045) #8f86e6}
.cc-back .cc-hex{background:linear-gradient(135deg,${HUES.ember},${HUES.bloom} 40%,${HUES.tide} 70%,${HUES.moss});color:#fff;inset:26% 16%}
.cc-back .cc-hex b{font-weight:900;font-size:calc(var(--w)*.24);letter-spacing:.02em;text-shadow:0 1px 2px rgba(0,0,0,.5)}
button.cc-card{cursor:pointer}
button.cc-card:focus-visible{outline:3px solid #fff;outline-offset:3px}
.cc-card.playable{transform:translateY(-10px)}
.cc-card.playable:hover{transform:translateY(-16px)}
.cc-card.dim{filter:saturate(.35) brightness(.7)}
.cc-card.drawn{box-shadow:0 0 0 3px #fff,0 0 22px 6px rgba(255,255,255,.6)}
@keyframes cc-land{from{transform:translate(var(--fx,0),var(--fy,120px)) rotate(-25deg) scale(.7);opacity:.2}to{transform:none;opacity:1}}
@keyframes cc-deal{from{transform:translateY(-60px) scale(.6);opacity:0}to{transform:none;opacity:1}}
.cc-card.land{animation:cc-land .38s cubic-bezier(.2,.9,.3,1.2)}
.cc-card.deal{animation:cc-deal .35s ease-out backwards}
@media (prefers-reduced-motion:reduce){.cc-card,.cc-card.land,.cc-card.deal{animation:none;transition:none}}
`;
