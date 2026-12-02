// Optional viewer: toolbar, 2D/3D stage, narrative walkthrough, selection and provenance panels,
// pop-out details, clusters, collection plan, hypothesis board.
// Everything here uses only the public Timeline and renderer APIs; applications can replace it.
import { Canvas2DRenderer, fmtCount, provLine } from '../render/canvas2d.js';
import { WebGL3DRenderer } from '../render/webgl3d.js';
import { lintNarrative } from '../analysis/narrative.js';
import { fmtTime, fmtDuration, US } from '../core/time.js';
import { DARK, gapColor, gapLabel } from '../render/theme.js';
import { FLAG } from '../core/store.js';
import { relevance, omitted, stepStates, matrix } from '../analysis/relevance.js';
import { tier, tally, linchpins } from '../analysis/standing.js';
import { exportCSV } from '../export/csv.js';
import { STATUS as ASSET } from '../analysis/assets.js';

const CSS = `
.tp-root{position:relative;display:flex;flex-direction:column;height:100%;background:#0e1116;color:#d6dde8;font:12px/1.45 ui-sans-serif,system-ui,sans-serif}
.tp-crumb{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;margin-bottom:8px;color:#7c8798}
.tp-crumb a{color:#58a6c9;cursor:pointer}.tp-crumb a:hover{text-decoration:underline}.tp-crumb b{color:#e6edf3}
.tp-q{font-size:1.15em;font-weight:600;color:#fff}.tp-ans{margin-top:4px;line-height:1.5}
.tp-chip{display:inline-block;padding:0 7px;border-radius:9px;border:1px solid;font-size:.9em;white-space:nowrap}
.tp-asset{display:flex;gap:8px;align-items:baseline;padding:4px 6px;border-radius:5px;cursor:pointer}.tp-asset:hover{background:#1a212c}
.tp-asset span.n{color:#e6edf3;flex:1}.tp-asset span.w{color:#7c8798;white-space:nowrap}
.tp-menu{position:absolute;z-index:30;top:100%;left:0;margin-top:4px;min-width:310px;background:#151a22;border:1px solid #2a3342;border-radius:8px;padding:10px 12px;display:none;flex-direction:column;gap:8px;box-shadow:0 10px 30px #0009}
.tp-menu.open{display:flex}.tp-menu label{display:flex;gap:8px;align-items:center;justify-content:space-between;color:#c9d3e0}.tp-menu label.c{justify-content:flex-start}
.tp-menu hr{border:0;border-top:1px solid #232b38;margin:2px 0;width:100%}.tp-menu small{color:#7c8798}
.tp-count{color:#9aa6b8;cursor:pointer;white-space:nowrap}.tp-count.on{color:#e0b34a}
.tp-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:7px 10px;background:#151a22;border-bottom:1px solid #1e2530}
.tp-bar label{display:flex;gap:5px;align-items:center;color:#9aa6b8;white-space:nowrap}
.tp-root select,.tp-root input[type=search],.tp-root button{background:#0e1116;color:#d6dde8;border:1px solid #2a3342;border-radius:5px;padding:3px 7px;font:inherit}
.tp-root button:hover{border-color:#58a6c9;cursor:pointer}
.tp-root button.on{background:#58a6c9;color:#0e1116;border-color:#58a6c9}
.tp-seg{display:flex}.tp-seg button{border-radius:0}.tp-seg button:first-child{border-radius:5px 0 0 5px}.tp-seg button:last-child{border-radius:0 5px 5px 0;border-left:0}
.tp-stat{margin-left:auto;color:#7c8798;font-variant-numeric:tabular-nums;white-space:nowrap}
.tp-main{flex:1;display:flex;min-height:0}
.tp-stage{flex:1;position:relative;min-width:0;overflow:hidden}
.tp-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.tp-tip{position:absolute;pointer-events:none;background:#151a22;border:1px solid #2a3342;border-radius:6px;padding:6px 8px;max-width:340px;box-shadow:0 4px 16px #0008;display:none;z-index:5}
.tp-tip b{color:#fff}.tp-tip .d{color:#9aa6b8}
.tp-help{position:absolute;right:8px;bottom:6px;color:#7c8798;pointer-events:none;background:#0e1116cc;padding:2px 7px;border-radius:4px}
.tp-side{width:360px;flex:none;display:flex;flex-direction:column;position:relative;background:#12161d;border-left:1px solid #1e2530;min-height:0}
.tp-side-head{display:flex;gap:6px;align-items:center;padding:5px 8px 5px 12px;background:#161b24;border-bottom:1px solid #1e2530;color:#9aa6b8;flex:none;user-select:none}
.tp-side-head b{color:#e6edf3;font-weight:600;margin-right:auto}
.tp-side-nav{display:flex;align-items:center;gap:4px}.tp-side-nav span{min-width:46px;text-align:center;color:#9aa6b8;font-variant-numeric:tabular-nums}
.tp-side-head button.ic{width:28px;height:24px;padding:0;display:inline-flex;align-items:center;justify-content:center}.tp-side-head button.ic svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.tp-side-head button.ic:disabled{opacity:.35;cursor:default}.tp-side-head button{padding:2px 8px}
.tp-side-body{flex:1;overflow:auto;min-height:0}
.tp-pin{flex:none;display:flex;flex-direction:column;min-height:0;background:#141a23;padding:8px 12px 6px}
.tp-pin .tp-crumb{margin-bottom:4px}
.tp-pin-top{display:flex;gap:8px;align-items:flex-start}.tp-pin-top .tp-step-title{flex:1;margin:0;cursor:pointer}
.tp-pin-top button{padding:0 7px;line-height:1.5;flex:none}
.tp-pin-text{overflow:auto;min-height:0;flex:1;margin-top:4px}
.tp-pin .tp-nav{margin-top:6px;flex:none}
.tp-pin.shut .tp-pin-text,.tp-pin.shut .tp-nav,.tp-pin.shut .tp-pin-pick{display:none}
.tp-pin.shut .tp-step-title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tp-pin-bar{flex:none;height:9px;cursor:row-resize;background:#161b24;border-top:1px solid #1e2530;border-bottom:1px solid #1e2530;position:relative;touch-action:none}
.tp-pin-bar::after{content:'';position:absolute;left:calc(50% - 18px);top:3px;width:36px;height:2px;border-radius:2px;background:#5c6a80}.tp-pin-bar:hover::after{background:#6ef3ff}
.tp-side-grip{position:absolute;left:-4px;top:0;bottom:0;width:8px;cursor:col-resize;z-index:2}
.tp-side-grip::after{content:'';position:absolute;left:3px;top:calc(50% - 18px);width:2px;height:36px;border-radius:2px;background:#5c6a80}.tp-side-grip:hover::after{background:#6ef3ff}
.tp-corner{position:absolute;right:0;bottom:0;width:22px;height:22px;cursor:nwse-resize;z-index:3;border-bottom-right-radius:9px;touch-action:none;
  background:linear-gradient(135deg,transparent 0 46%,#5c6a80 46% 52%,transparent 52% 60%,#5c6a80 60% 66%,transparent 66% 74%,#5c6a80 74% 80%,transparent 80%)}
.tp-corner:hover,.tp-corner.drag{background:linear-gradient(135deg,transparent 0 46%,#6ef3ff 46% 52%,transparent 52% 60%,#6ef3ff 60% 66%,transparent 66% 74%,#6ef3ff 74% 80%,transparent 80%);box-shadow:inset -2px -2px 0 #6ef3ff55}
.tp-side:not(.float) .tp-corner{display:none}
@keyframes tp-corner-hint{0%{transform:translate(0,0) scale(1);filter:none}18%{transform:translate(-6px,-6px) scale(1.7);filter:brightness(2.2) drop-shadow(0 0 6px #6ef3ff)}36%{transform:translate(0,0) scale(1);filter:brightness(1.3)}54%{transform:translate(-4px,-4px) scale(1.45);filter:brightness(2) drop-shadow(0 0 5px #6ef3ff)}72%{transform:translate(0,0) scale(1);filter:brightness(1.2)}86%{transform:translate(-1px,-1px) scale(1.15)}100%{transform:translate(0,0) scale(1);filter:none}}
.tp-corner.hint{animation:tp-corner-hint 1.5s ease-out 0.25s 1 both;transform-origin:100% 100%}
@media(prefers-reduced-motion:reduce){.tp-corner.hint{animation:none;box-shadow:inset -3px -3px 0 #6ef3ff}}
.tp-side.float{position:absolute;z-index:24;border:1px solid #2a3342;border-radius:10px;box-shadow:0 14px 40px #000a;overflow:hidden;min-width:300px;min-height:220px;max-width:96%;max-height:94%}
.tp-side.float .tp-side-head{cursor:move}.tp-side.float .tp-side-grip{display:none}
.tp-sec{padding:10px 12px;border-bottom:1px solid #1e2530}
.tp-sec h3,.tp-pop h3{margin:0 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#7c8798;font-weight:600}
.tp-pop h3{margin-top:14px}
.tp-step-title{font-size:15px;font-weight:600;color:#fff;margin:2px 0 6px}
.tp-step-text{color:#c3ccd9;font-size:13px;line-height:1.5}
.tp-nav{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:9px}.tp-nav span{color:#7c8798;margin:0 auto 0 4px}
.tp-cite{display:flex;gap:6px;padding:3px 0;cursor:pointer;color:#c3ccd9}.tp-cite:hover{color:#fff}
.tp-cite i{font-style:normal;color:#58a6c9;min-width:30px;font-variant-numeric:tabular-nums}
.tp-why{display:block;font-size:11px;color:#7c8798}.tp-why.prov{color:#ffd166}
.tp-kv{display:grid;grid-template-columns:96px 1fr;gap:2px 8px;margin:0}.tp-kv dt{color:#7c8798}.tp-kv dd{margin:0;word-break:break-word}
.tp-tag{display:inline-block;padding:0 6px;border-radius:9px;border:1px solid;font-size:11px;margin-right:4px}
.tp-prov{border-left:3px solid #ffd166;padding:2px 0 2px 8px;margin:6px 0;color:#ffd166}
.tp-prov .tp-kv dt{color:#b99a4c}.tp-prov .tp-kv dd{color:#e9dcb5}
.tp-raw{background:#0b0e13;border:1px solid #1e2530;border-radius:5px;padding:6px 8px;white-space:pre-wrap;word-break:break-word;font:11px ui-monospace,Menlo,monospace;color:#c3ccd9;max-height:180px;overflow:auto;margin:4px 0 0}
.tp-hyp{padding:6px 8px;border:1px solid #2a3342;border-radius:6px;margin-bottom:6px;cursor:pointer}.tp-hyp.on{border-color:#58a6c9;background:#151c26}
.tp-hbar{display:flex;height:6px;border-radius:3px;overflow:hidden;background:#1e2530;margin:5px 0 3px}
.tp-lint{color:#9aa6b8;padding:2px 0}.tp-lint.warn{color:#e0b34a}.tp-lint.error{color:#f0524f}
.tp-legend{display:flex;flex-wrap:wrap;gap:4px 12px;color:#9aa6b8}.tp-legend span{display:flex;align-items:center;gap:5px}
.tp-sw{width:10px;height:10px;display:inline-block;flex:none}
.tp-split{margin-top:6px;padding-top:6px;border-top:1px dashed #2a3342;color:#7c8798}
.tp-pop{position:absolute;z-index:20;display:flex;flex-direction:column;min-width:300px;min-height:180px;max-width:96%;max-height:94%;background:#12161d;border:1px solid #3a4658;border-radius:8px;box-shadow:0 12px 40px #000a;overflow:hidden}
.tp-pop-head{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:7px 9px;background:#1a212c;border-bottom:1px solid #2a3342;cursor:move;user-select:none}
.tp-pop-head b{color:#fff;margin-right:auto}
.tp-pop-body{flex:1;overflow:auto;padding:10px 12px 14px;font-size:13px;line-height:1.5}
.tp-note{display:none;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:6px 10px;background:#0f2a30;border-bottom:1px solid #1c4a54;color:#bfeef4}
.tp-note b{color:#6ef3ff}.tp-note .sp{margin-left:auto;display:flex;gap:6px;align-items:center}
.tp-note button.hot{border-color:#6ef3ff;color:#6ef3ff}
.tp-concl{flex-basis:100%;display:flex;flex-direction:column;gap:2px}
.tp-concl div{cursor:pointer;padding:2px 8px;border-left:3px solid #e0b34a;color:#f3e3b5}.tp-concl div:hover{color:#fff}
.tp-concl div.contradiction,.tp-concl div.withdrawn{border-color:#f0524f}.tp-concl div.confirmed,.tp-concl div.resolved,.tp-concl div.obtained{border-color:#35d0a5}
.tp-side select{min-width:0;max-width:100%;flex:1}
.tp-lens{margin-top:8px;padding:7px 9px;border:1px solid #2a3342;border-radius:6px;background:#0f141b}
.tp-lens a{color:#58a6c9;cursor:pointer;text-decoration:underline}
.tp-strip{display:flex;flex-wrap:wrap;gap:3px;align-items:center;margin-top:8px}
.tp-strip i{width:14px;height:14px;border-radius:3px;border:1px solid #3a4658;cursor:pointer;box-sizing:border-box}
.tp-strip i.cur{outline:2px solid #fff;outline-offset:1px}
.tp-mx{border-collapse:collapse;margin-top:6px;width:100%}.tp-mx td,.tp-mx th{padding:2px 5px;border-bottom:1px solid #1e2530;text-align:center;font-weight:400}.tp-mx td:first-child,.tp-mx th:first-child{text-align:left}
@media(max-width:900px){.tp-main{flex-direction:column}.tp-side:not(.float){width:auto !important;max-height:45%;border-left:0;border-top:1px solid #1e2530}.tp-side-grip{display:none}}
`;

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};
const STATUS = { open: ['not sought', '#e0b34a'], requested: ['requested', '#58a6c9'], obtained: ['obtained', '#35d0a5'], unavailable: ['unavailable', '#f0524f'] };

/**
 * @param {HTMLElement} el
 * @param {import('../core/timeline.js').Timeline} tl
 * @returns {{destroy():void, setMode(m:'2d'|'3d'):void}}
 */
export function mountViewer(el, tl, opts = {}) {
  if (!document.getElementById('tp-css')) document.head.append(h('style', { id: 'tp-css' }, CSS));
  const th = DARK;
  let s = tl.store;                       // append() swaps the store, so this is refreshed on every 'data' event
  let mode = '2d', anim = 0, r3 = null, pop = null, otherEl = null, level = opts.notify || 'mine', visitAt = 0;

  const c2 = h('canvas'), c3 = h('canvas'), ov = h('canvas', { style: 'pointer-events:none' }), tip = h('div', { class: 'tp-tip' }), help = h('div', { class: 'tp-help' });
  const stage = h('div', { class: 'tp-stage' }, c2, c3, ov, tip, help);
  // The information panel. Docked beside the timeline it can be made wider; detached it floats
  // over the timeline, moves by its header and resizes from its corner, so long text can be read
  // at whatever size suits. It is never modal: every control on the page keeps working.
  const sideBody = h('div', { class: 'tp-side-body' }), sideGrip = h('div', { class: 'tp-side-grip', title: 'Drag to resize the panel' });
  const sideState = { floating: false, w: 360, x: null, y: 70, fw: 560, fh: 620, font: 12 };
  const sideBtn = h('button', { onclick: () => (sideState.floating ? dockSide() : detachSide()) });
  const fontBtn = (d, t, title) => h('button', { title, onclick: () => { sideState.font = Math.max(11, Math.min(20, sideState.font + d)); side.style.fontSize = sideState.font + 'px'; } }, t);
  // Back and forward through the narrative, always in reach however far the panel is scrolled.
  const icon = (d) => { const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path'); svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', d); svg.append(path); return svg; };
  const navPrev = h('button', { class: 'ic', 'aria-label': 'Previous step', onclick: () => prev() }, icon('M10 3 5 8l5 5')), navNext = h('button', { class: 'ic', 'aria-label': 'Next step', onclick: () => next() }, icon('M6 3l5 5-5 5'));
  const navAt = h('span', {}), sideNav = h('div', { class: 'tp-side-nav' }, navPrev, navAt, navNext);
  function syncNav() {
    const steps = tl.steps(), k = tl.view.step, on = steps.length > 0 || reads();
    sideNav.style.display = on ? '' : 'none'; if (!on) return;
    const rd = reads() ? tl.reading() : null, at = rd ? tl.readIndex() : -1, more = rd && at + 1 < rd.items.length, less = rd && at > 0;
    navAt.textContent = k < 0 ? (steps.length ? `– / ${steps.length}` : '') : `${k + 1} / ${steps.length}`;
    navPrev.disabled = !(k > 0 || less); navNext.disabled = !(k + 1 < steps.length || more);
    const nx = k + 1 < steps.length ? steps[k + 1].title : more ? rd.items[at + 1].label : '', pv = k > 0 ? steps[k - 1].title : less ? rd.items[at - 1].label : '';
    navNext.title = k < 0 && steps.length ? 'Start the walkthrough' : nx ? 'Next: ' + nx : 'End of the case'; navPrev.title = pv ? 'Previous: ' + pv : 'At the beginning';
  }
  const sideHead = h('div', { class: 'tp-side-head' }, h('b', {}, 'Case panel'), sideNav, fontBtn(-1, 'A−', 'Smaller text'), fontBtn(1, 'A+', 'Larger text'), sideBtn);
  // A ridged corner you can see and grab: drag it to resize a floating panel.
  const corner = (target, min = [300, 220]) => { const c = h('div', { class: 'tp-corner', title: 'Drag to resize' }); let d = null;
    c.addEventListener('pointerdown', (ev) => { d = { x: ev.clientX, y: ev.clientY, w: target.offsetWidth, h: target.offsetHeight }; c.classList.add('drag'); c.setPointerCapture(ev.pointerId); ev.preventDefault(); ev.stopPropagation(); });
    c.addEventListener('pointermove', (ev) => { if (!d) return; const b = root.getBoundingClientRect();
      target.style.width = Math.max(min[0], Math.min(b.width - target.offsetLeft - 4, d.w + ev.clientX - d.x)) + 'px';
      target.style.height = Math.max(min[1], Math.min(b.height - target.offsetTop - 4, d.h + ev.clientY - d.y)) + 'px'; });
    const end = () => { d = null; c.classList.remove('drag'); }; c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('animationend', () => c.classList.remove('hint'));
    // Called when the panel pops out: the corner nudges outward twice, so the movement says it can be dragged. It moves inward, because the panel clips what leaves it.
    c.hint = () => { c.classList.remove('hint'); void c.offsetWidth; c.classList.add('hint'); if (matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(() => c.classList.remove('hint'), 1800); };
    return c; };
  // The narrative is pinned above the rest of the panel, so the step being read stays in view while
  // its evidence and the details scroll beneath. It takes what it needs up to a ceiling the reader
  // can drag, and folds to its title line with one click. It never changes size on its own.
  const pinEl = h('div', { class: 'tp-pin' }), pinBar = h('div', { class: 'tp-pin-bar', title: 'Drag to give the narrative more or less room' });
  const pinState = { h: null, shut: opts.narrative === 'collapsed' || (opts.narrative !== 'open' && typeof innerHeight === 'number' && innerHeight < 560) };
  const pinCap = () => { const H = side.clientHeight || 600; return pinState.h != null ? Math.max(70, Math.min(H * 0.75, pinState.h)) : Math.round(H * 0.4); };
  const fitPin = () => { pinEl.style.maxHeight = pinState.shut ? '' : pinCap() + 'px'; pinEl.classList.toggle('shut', pinState.shut); pinBar.style.display = pinState.shut || pinEl.style.display === 'none' ? 'none' : ''; };
  { let d = null;
    pinBar.addEventListener('pointerdown', (ev) => { d = { y: ev.clientY, h: pinEl.offsetHeight }; pinBar.setPointerCapture(ev.pointerId); ev.preventDefault(); });
    pinBar.addEventListener('pointermove', (ev) => { if (!d) return; pinState.h = d.h + ev.clientY - d.y; fitPin(); });
    pinBar.addEventListener('pointerup', () => { d = null; });
    pinBar.addEventListener('dblclick', () => { pinState.h = null; fitPin(); }); }
  const side = h('aside', { class: 'tp-side' }, sideGrip, sideHead, pinEl, pinBar, sideBody);
  const sideCorner = corner(side); side.append(sideCorner);
  function placeSide() {
    const f = sideState.floating; side.classList.toggle('float', f);
    sideBtn.textContent = f ? 'Dock' : 'Detach'; sideBtn.title = f ? 'Put the panel back beside the timeline' : 'Float the panel over the timeline, to move and resize it';
    if (f) { const b = root.getBoundingClientRect(); if (sideState.x == null) sideState.x = Math.max(8, b.width - sideState.fw - 24);
      sideState.x = Math.max(0, Math.min(b.width - 120, sideState.x)); sideState.y = Math.max(0, Math.min(b.height - 60, sideState.y));
      Object.assign(side.style, { left: sideState.x + 'px', top: sideState.y + 'px', width: Math.min(sideState.fw, b.width - 8) + 'px', height: Math.min(sideState.fh, b.height - 8) + 'px' }); }
    else Object.assign(side.style, { left: '', top: '', height: '', width: sideState.w + 'px' });
  }
  function detachSide() { if (sideState.floating) return; sideState.floating = true; root.append(side); placeSide(); sideCorner.hint(); }
  function dockSide() { if (!sideState.floating) return; sideState.fw = side.offsetWidth; sideState.fh = side.offsetHeight; sideState.floating = false; mainEl.append(side); placeSide(); }
  { let d = null;
    sideHead.addEventListener('pointerdown', (ev) => { if (!sideState.floating || ev.target.closest('button')) return; d = { x: ev.clientX - side.offsetLeft, y: ev.clientY - side.offsetTop }; sideHead.setPointerCapture(ev.pointerId); });
    sideHead.addEventListener('pointermove', (ev) => { if (!d) return; const b = root.getBoundingClientRect();
      sideState.x = Math.max(0, Math.min(b.width - 120, ev.clientX - d.x)); sideState.y = Math.max(0, Math.min(b.height - 60, ev.clientY - d.y));
      side.style.left = sideState.x + 'px'; side.style.top = sideState.y + 'px'; });
    sideHead.addEventListener('pointerup', () => { d = null; });
    sideHead.addEventListener('dblclick', (ev) => { if (!ev.target.closest('button')) (sideState.floating ? dockSide() : detachSide()); });
    let g = null;
    sideGrip.addEventListener('pointerdown', (ev) => { g = { x: ev.clientX, w: side.offsetWidth }; sideGrip.setPointerCapture(ev.pointerId); ev.preventDefault(); });
    sideGrip.addEventListener('pointermove', (ev) => { if (!g) return; sideState.w = Math.max(260, Math.min(root.getBoundingClientRect().width * 0.7, g.w + (g.x - ev.clientX))); side.style.width = sideState.w + 'px'; });
    sideGrip.addEventListener('pointerup', () => { g = null; }); }
  const stat = h('span', { class: 'tp-stat' });
  const b2 = h('button', { onclick: () => setMode('2d') }, '2D'), b3 = h('button', { onclick: () => setMode('3d') }, '3D');
  const sel = (items, cur, fn) => { const e = h('select', { onchange: () => fn(e.value) }, items.map(([v, t]) => h('option', { value: v, selected: v === cur ? '' : null }, t))); return e; };
  const pivotSel = sel([['entity', 'entity'], ['source', 'evidence source'], ['kind', 'event kind'], ['group', 'group'], ['origin', 'origin of data'], ['spread', 'order of compromise']], tl.view.pivot, (v) => tl.setPivot(v));
  const lensName = (id = tl.view.hypothesis) => { const L = tl.lens(id); return L && L.kind ? L.label : id; };
  const hypItems = () => { const L = tl.lens(); return [['', 'none'], ...tl.hyp.map((x) => [x.id, `${x.id}: ${x.name}`]), ...(L && L.kind ? [[L.id, `${L.kind}: ${L.label}`]] : [])]; };
  const hypSel = sel(hypItems(), tl.view.hypothesis || '', (v) => tl.setHypothesis(v || null));
  const engSel = sel([['wasm', 'WASM (Rust)'], ['js', 'JavaScript']], tl.engine.name, async (v) => { try { await tl.setEngine(v); } catch (e) { engSel.value = tl.engine.name; } });
  const skew = h('input', { type: 'checkbox', checked: '', onchange: () => tl.setSkew(skew.checked) });
  const inf = h('input', { type: 'checkbox', onchange: () => tl.setFilter({ hideInferred: inf.checked }) });
  const trace = h('input', { type: 'checkbox', onchange: () => tl.setTrace(trace.checked) });
  const search = h('input', { type: 'search', placeholder: 'filter text', size: 12, oninput: () => tl.setFilter({ text: search.value }) });
  // ---- View menu: every choice about what is shown, in one place. What is set here stays set. ----
  const q = tl.view.quiet;
  const hideBox = h('input', { type: 'checkbox', checked: q.hide ? '' : null, onchange: () => tl.setQuiet({ hide: hideBox.checked }) });
  const tierSel = sel([['suspected', 'suspected and above'], ['correlated', 'correlated and above'], ['direct', 'direct only']], q.minTier, (v) => tl.setQuiet({ minTier: v }));
  const srcNum = h('input', { type: 'number', min: '1', max: '9', value: String(q.minSources), style: 'width:52px', onchange: () => tl.setQuiet({ minSources: Math.max(1, Math.min(9, +srcNum.value || 1)) }) });
  const undBox = h('input', { type: 'checkbox', checked: q.undistinguishing ? '' : null, onchange: () => tl.setQuiet({ undistinguishing: undBox.checked }) });
  const thC = h('input', { type: 'range', min: '0.5', max: '2.9', step: '0.1', value: String(tl.tiers.correlated), oninput: () => { tl.setTiers({ correlated: +thC.value }); syncMenu(); } });
  const thD = h('input', { type: 'range', min: '0.6', max: '3', step: '0.1', value: String(tl.tiers.direct), oninput: () => { tl.setTiers({ direct: +thD.value }); syncMenu(); } });
  const thNote = h('small', {});
  const saveCSV = () => { const blob = new Blob([exportCSV(tl, { version: opts.version })], { type: 'text/csv;charset=utf-8' }), a = h('a', { href: URL.createObjectURL(blob), download: (s.meta.title || 'timeline').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() + '.csv' });
    root.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const menu = h('div', { class: 'tp-menu' },
    h('label', { class: 'c', title: 'When you choose a hypothesis, remove everything it makes no claim about. Evidence gaps, contradictions, evidence against it and what you select are always kept.' }, hideBox, 'Hide what is not relevant'),
    h('small', {}, 'Applies when you choose a hypothesis yourself. Selecting an event only dims the rest.'),
    h('label', {}, 'Minimum strength', tierSel), h('label', {}, 'Minimum independent sources', srcNum),
    h('label', { class: 'c', title: 'Evidence that every hypothesis scores alike says nothing about which is right.' }, undBox, 'Hide evidence that does not distinguish'),
    h('hr'), h('label', { class: 'c' }, inf, 'Hide inferred events'),
    h('label', { class: 'c', title: 'Apply per-source clock offsets. Turn off to see what the raw timestamps claim.' }, skew, 'Correct clocks'),
    h('hr'), h('label', { title: 'A claim scoring at least this draws as correlated' }, 'Correlated from', thC), h('label', { title: 'A claim scoring at least this draws as direct' }, 'Direct from', thD), thNote,
    h('hr'), h('button', { title: 'Everything the current view holds as relevant, over the whole case: events, gaps, links and claims', onclick: saveCSV }, 'Export this view as CSV'));
  const viewBtn = h('button', { onclick: (ev) => { ev.stopPropagation(); menu.classList.toggle('open'); } }, 'View ▾');
  const viewWrap = h('span', { style: 'position:relative' }, viewBtn, menu);
  menu.addEventListener('click', (ev) => ev.stopPropagation());
  const closeMenu = () => menu.classList.remove('open');
  document.addEventListener('click', closeMenu);
  const count = h('span', { class: 'tp-count', title: 'What the view is showing. Click to change it.', onclick: (ev) => { ev.stopPropagation(); menu.classList.toggle('open'); } });
  function syncMenu() {
    const v = tl.view.quiet, hd = tl.hidden(), t = tl.tiers, moved = t.correlated !== (s.meta.tiers?.correlated ?? 1.5) || t.direct !== (s.meta.tiers?.direct ?? 2.5);
    hideBox.checked = v.hide; tierSel.value = v.minTier; srcNum.value = String(v.minSources); undBox.checked = v.undistinguishing;
    thC.value = String(t.correlated); thD.value = String(t.direct);
    thNote.textContent = `correlated from ${t.correlated}, direct from ${t.direct}` + (moved ? ' (changed from the case\u2019s own; exports say so)' : '');
    const why = tl.hiding ? `evidence bearing on ${lensName()}` + (v.minTier !== 'suspected' ? `, ${v.minTier} and above` : '') + (v.minSources > 1 ? `, ${v.minSources}+ sources` : '') : hd.shown < hd.total ? 'filtered' : '';
    const nf = (x) => x.toLocaleString('en-US');
    count.textContent = hd.shown < hd.total ? `showing ${nf(hd.shown)} of ${nf(hd.total)} events: ${why}` : `all ${nf(hd.total)} events`;
    count.classList.toggle('on', hd.shown < hd.total);
  }

  const bar = h('div', { class: 'tp-bar' },
    h('div', { class: 'tp-seg' }, b2, b3),
    h('label', {}, 'Lanes by', pivotSel), h('label', {}, 'Hypothesis', hypSel),
    viewWrap, count,
    h('label', { title: 'With an event selected, follow its whole causal chain instead of only direct links.' }, trace, 'Trace chain'), search,
    h('label', {}, 'Engine', engSel), h('button', { onclick: () => { tl.leaveStep(); tl.fit(); } }, 'Fit all'), stat);
  const note = h('div', { class: 'tp-note', role: 'status' });
  const mainEl = h('div', { class: 'tp-main' }, stage, side);
  const root = h('div', { class: 'tp-root' }, bar, note, mainEl);
  el.replaceChildren(root);

  const r2 = new Canvas2DRenderer(c2, tl);
  const onFrame = (ms, sc) => {
    const conf = tl.stats.conflicts.length, f = sc.focus.set;
    stat.textContent = `${fmtCount(s.n)} events · ${sc.marks.length + sc.pins.length} drawn individually · ${tl.engine.name} · ${ms.toFixed(1)} ms/frame` + (conf ? ` · ${conf} contradicted` : '');
    if (otherEl) {
      let other = 0; for (const i of sc.marks) if (!f.has(i)) other++; for (const i of sc.pins) if (!f.has(i)) other++;
      let binned = 0; for (let L = 0; L < sc.lanes.length; L++) if (!sc.laneDetail[L]) binned += sc.laneTotal[L];
      otherEl.textContent = `Not related: ${other} other events drawn in view` + (binned ? `, plus about ${fmtCount(binned)} in density bars` : '') + '. They are dimmed.';
    }
  };
  r2.onFrame = onFrame;

  function setMode(m) {
    m = String(m).toLowerCase();
    if (m !== '2d' && m !== '3d') return;                  // unknown values are ignored, never applied
    if (m === '3d' && !r3) { try { r3 = new WebGL3DRenderer(c3, ov, tl); r3.onFrame = onFrame; } catch (e) { help.textContent = e.message; m = '2d'; } }
    mode = m; b2.classList.toggle('on', m === '2d'); b3.classList.toggle('on', m === '3d');
    c2.style.display = m === '2d' ? '' : 'none'; c3.style.display = ov.style.display = m === '3d' ? '' : 'none';
    r2.enabled = m === '2d'; if (r3) r3.enabled = m === '3d';
    help.textContent = m === '2d' ? 'wheel: zoom · drag: pan and scroll · click: inspect · double-click: zoom in'
      : 'drag: orbit · wheel: zoom time · shift-drag: pan time · ctrl-wheel: distance · click: inspect';
    active().invalidate();
  }

  // ---- interaction ----
  let drag = null;
  const rel = (ev) => { const b = stage.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };
  const active = () => (mode === '3d' && r3 ? r3 : r2);
  stage.addEventListener('wheel', (ev) => {
    ev.preventDefault(); cancelAnimationFrame(anim);
    const [x, y] = rel(ev);
    if (mode === '3d' && ev.ctrlKey) { r3.cam.dist = Math.max(4, Math.min(40, r3.cam.dist * Math.exp(ev.deltaY * 0.002))); r3.invalidate(); return; }
    const anchor = mode === '2d' ? r2.timeAt(Math.max(x, 168)) : r3.timeAt(x, y);
    if (ev.shiftKey) tl.pan((ev.deltaY || ev.deltaX) * (tl.view.t1 - tl.view.t0) / 800);
    else tl.zoom(Math.exp(ev.deltaY * 0.0016), anchor);
  }, { passive: false });
  stage.addEventListener('pointerdown', (ev) => { const [x, y] = rel(ev); drag = { x, y, moved: false, shift: ev.shiftKey || ev.button === 2 }; stage.setPointerCapture(ev.pointerId); cancelAnimationFrame(anim); });
  stage.addEventListener('contextmenu', (ev) => ev.preventDefault());
  stage.addEventListener('pointermove', (ev) => {
    const [x, y] = rel(ev);
    if (drag) {
      const dx = x - drag.x, dy = y - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (!drag.moved) return;
      drag.x = x; drag.y = y; tip.style.display = 'none';
      if (mode === '2d') { r2.scrollY -= dy; tl.pan(-dx * (tl.view.t1 - tl.view.t0) / r2.plotW); }
      else if (drag.shift) tl.pan(-dx * (tl.view.t1 - tl.view.t0) / (r3.W * 0.7));
      else { r3.cam.yaw -= dx * 0.006; r3.cam.pitch = Math.max(0.12, Math.min(1.45, r3.cam.pitch + dy * 0.005)); r3.invalidate(); }
      return;
    }
    const hit = active().pick(x, y);
    if (!hit) { tip.style.display = 'none'; stage.style.cursor = ''; return; }
    stage.style.cursor = hit.type === 'event' ? 'pointer' : '';
    tip.replaceChildren(...tipContent(hit).filter(Boolean)); tip.style.display = 'block';
    const b = stage.getBoundingClientRect();
    tip.style.left = Math.min(x + 14, b.width - tip.offsetWidth - 6) + 'px'; tip.style.top = Math.min(y + 14, b.height - tip.offsetHeight - 6) + 'px';
  });
  stage.addEventListener('pointerup', (ev) => {
    const d = drag; drag = null; if (!d || d.moved) return;
    const hit = active().pick(...rel(ev));
    if (hit && hit.type === 'fresh') return nextFresh(hit.side);
    if (!hit && mode === '2d' && tl.pivot.by === 'entity' && tl.scopes().lenses.size) { const ln = r2.laneAt(...rel(ev)); if (ln) return openScope({ kind: 'asset', id: ln.key }); }
    tl.select(hit && hit.type === 'event' ? hit.i : -1);
  });
  stage.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  stage.addEventListener('dblclick', (ev) => { const [x, y] = rel(ev); animateTo(...zoomed(mode === '2d' ? r2.timeAt(x) : r3.timeAt(x, y), 0.25)); });
  const zoomed = (c, f) => { const w = (tl.view.t1 - tl.view.t0) * f; return [c - w / 2, c + w / 2]; };

  function tipContent(hit) {
    if (hit.type === 'event') {
      const i = tl.info(hit.i), res = i.interval[1] - i.interval[0] < US.s ? US.ms : US.s, why = tl.focus().why.get(hit.i);
      return [h('b', {}, (i.id ? i.id + ' · ' : '') + i.label), h('div', { class: 'd' }, `${i.entity.name} · ${i.source.name}`),
        h('div', {}, i.interval[1] - i.interval[0] > 2 * US.s ? `${fmtTime(i.interval[0], res)} to ${fmtTime(i.interval[1], res)} (${fmtDuration(i.interval[1] - i.interval[0])})` : fmtTime((i.interval[0] + i.interval[1]) / 2, res)),
        h('div', { style: `color:${th.prov}` }, provLine(s, hit.i, FLAG)),
        why && why !== 'selected' ? h('div', { class: 'd' }, 'related: ' + why) : null,
        i.conflict ? h('div', { style: `color:${th.conflict}` }, 'contradicts an ordering constraint') : null];
    }
    if (hit.type === 'fresh') return [h('b', {}, 'New evidence off screen'), h('div', { class: 'd' }, 'click to go to the nearest')];
    if (hit.type === 'gap') return [h('b', { style: `color:${gapColor(th, hit.gap)}` }, gapLabel(hit.gap) + (hit.gap.sourceName ? ' · ' + hit.gap.sourceName : '')), h('div', {}, hit.gap.reason),
      h('div', { class: 'd' }, `${fmtTime(hit.gap.t0)} to ${fmtTime(hit.gap.t1)} (${fmtDuration(hit.gap.t1 - hit.gap.t0)})`)];
    return [h('b', {}, `${hit.count} events`), h('div', { class: 'd' }, `${hit.lane.label} · ${fmtTime(hit.t0)} + ${fmtDuration(hit.t1 - hit.t0)}`),
      h('div', {}, `highest severity ${hit.peak}` + (hit.inferred ? ` · ${hit.inferred} inferred` : '')), h('div', { class: 'd' }, 'zoom in to see individual events')];
  }

  function animateTo(a, b, ms = 650) {
    cancelAnimationFrame(anim);
    const a0 = tl.view.t0, b0 = tl.view.t1, start = performance.now();
    const tick = (now) => {            // span is interpolated geometrically so long zooms feel even
      const u = Math.min(1, (now - start) / ms), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const span = Math.exp(Math.log(b0 - a0) + (Math.log(b - a) - Math.log(b0 - a0)) * e), c = (a0 + b0) / 2 + ((a + b) / 2 - (a0 + b0) / 2) * e;
      tl.setView(c - span / 2, c + span / 2);
      if (u < 1) anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  }
  const around = (i) => { const w = Math.max((i.interval[1] - i.interval[0]) * 3, 2 * US.min), c = (i.interval[0] + i.interval[1]) / 2; return [c - w / 2, c + w / 2]; };
  const extent = (idx) => { let a = Infinity, b = -Infinity; for (const i of idx) { if (s.tMin[i] < a) a = s.tMin[i]; if (s.tMax[i] > b) b = s.tMax[i]; } const p = Math.max((b - a) * 0.08, US.min); return [a - p, b + p]; };

  // Live additions: move through what is new without losing the current zoom level more than needed.
  function nextFresh(side) {
    const { t0, t1 } = tl.view; let best = -1;
    for (const i of tl.freshIdx()) { if (tl.mask && !tl.mask[i]) continue;
      if (side ? s.tMin[i] > t1 && (best < 0 || s.tMin[i] < s.tMin[best]) : s.tMax[i] < t0 && (best < 0 || s.tMax[i] > s.tMax[best])) best = i; }
    if (best >= 0) { const c = (s.tMin[best] + s.tMax[best]) / 2, w = t1 - t0; animateTo(c - w / 2, c + w / 2); }
  }
  function visit(list) { if (!list.length) return; const i = list[visitAt++ % list.length]; tl.select(i); animateTo(...around(tl.info(i))); }
  function openConclusion(c) {
    const idx = (c.events || []).map((id) => s.eventIds.get(id)).filter((i) => i !== undefined);
    if (c.step != null) { if (tl.view.story !== 'main') tl.setStory('main'); go(c.step); }
    else if (idx.length) { tl.select(idx[0]); animateTo(...(idx.length > 1 ? extent(idx) : around(tl.info(idx[0])))); }
    else if (c.window && c.window[1] > c.window[0]) { const p = (c.window[1] - c.window[0]) * 0.6; animateTo(c.window[0] - p, c.window[1] + p); }
  }
  function renderNote() {
    const n = tl.notices();
    if (!n.total && !n.conclusions.length && !n.moved) { note.style.display = 'none'; return; }
    const mine = level !== 'conclusions', hy = n.hypothesis;
    note.style.display = 'flex';
    note.replaceChildren(...[
      h('span', {}, h('b', {}, `${fmtCount(n.total)} new`), ` or revised event${n.total === 1 ? '' : 's'}` + (n.hiddenNew ? `, ${fmtCount(n.hiddenNew)} hidden by the current view` : '') + (n.moved ? ` · ${n.moved} moved (old position shown dashed)` : '')),
      mine && n.connected.length ? h('button', { class: 'hot', title: 'New evidence linked to what you have selected or what this step cites', onclick: () => visit(n.connected) }, `${n.connected.length} connected to what you are looking at`) : null,
      mine && hy && hy.events.length ? h('button', { class: 'hot', title: 'New evidence this hypothesis makes a claim about', onclick: () => visit(hy.events) }, `${hy.id}: +${hy.support} for, +${hy.contradict} against`) : null,
      level === 'everything' && n.total ? h('button', { onclick: () => animateTo(...extent(tl.freshIdx())) }, 'Show all new') : null,
      h('span', { class: 'sp' },
        h('label', { title: 'How much of the new evidence is called out here' }, 'Tell me about', sel([['mine', 'what I am looking at'], ['everything', 'everything'], ['conclusions', 'changed conclusions only']], level, (v) => { level = v; renderNote(); })),
        n.total ? h('button', { onclick: () => visit(tl.freshIdx()) }, 'Review') : null,
        h('button', { title: 'Clear the new and moved marks', onclick: () => tl.acknowledge() }, 'Mark as seen')),
      n.conclusions.length ? h('div', { class: 'tp-concl' }, n.conclusions.slice(-8).map((c) => h('div', { class: c.kind, onclick: () => openConclusion(c) }, c.message)),
        n.conclusions.length > 8 ? h('span', { style: 'color:#7c8798' }, `and ${n.conclusions.length - 8} earlier changes`) : null) : null,
    ].filter(Boolean));
  }

  // Reading through: Next at the end of a scope carries on into the next one (ADR 0003).
  const reads = () => tl.scopes().lenses.size > 0;
  function afterRead(it) { if (!it) return; hypSel.replaceChildren(...hypItems().map(([v, t]) => h('option', { value: v }, t))); hypSel.value = tl.view.hypothesis || '';
    const st = tl.steps()[tl.view.step], L = tl.lens(); if (st) enter(st); else if (L && L.byEvent.size) animateTo(...extent([...L.byEvent.keys()])); }
  function next() { const n = tl.steps().length, k = tl.view.step; if (k + 1 < n) return go(k + 1); if (reads()) afterRead(tl.readStep(1)); }
  function prev() { const k = tl.view.step; if (k > 0) return go(k - 1); if (reads()) afterRead(tl.readStep(-1)); }
  function switchStory(id) { const land = tl.setStory(id); if (land >= 0) enter(tl.steps()[land]); }
  function go(k) { const st = tl.goStep(k); if (st) enter(st); }
  function enter(st) {
    hypSel.value = tl.view.hypothesis || ''; pivotSel.value = tl.view.pivot;
    if ((st.view === '2d' || st.view === '3d') && st.view !== mode && !opts.lockMode) setMode(st.view);
    if (Array.isArray(st.window) && st.window[0] < st.window[1]) { const p = (st.window[1] - st.window[0]) * 0.06; animateTo(st.window[0] - p, st.window[1] + p); }
  }

  // ---- shared pieces ----
  const evRow = (i, why, arrow) => h('div', { class: 'tp-cite', onclick: () => tl.select(i) }, h('i', {}, arrow || s.rows[i].id || '·'),
    h('span', {}, (arrow && s.rows[i].id ? s.rows[i].id + ' ' : '') + (s.rows[i].label || ''), why ? h('span', { class: 'tp-why' + (/evidence|inferred from/.test(why) ? ' prov' : '') }, why) : null));
  const kv = (pairs) => h('dl', { class: 'tp-kv' }, pairs.filter(([, v]) => v != null && v !== '').map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  const tags = (i) => h('div', { style: 'margin-bottom:6px' },
    h('span', { class: 'tp-tag', style: `color:${th.sev[s.sev[i.index]]}` }, 'severity ' + s.sev[i.index]),
    h('span', { class: 'tp-tag', style: `color:${i.observed ? '#9aa6b8' : th.prov}` }, i.observed ? 'observed' : 'inferred'),
    i.conflict ? h('span', { class: 'tp-tag', style: `color:${th.conflict}` }, 'contradiction') : null,
    i.origin.supplied ? h('span', { class: 'tp-tag', style: `color:${th.supplied}`, title: i.origin.verified ? `verified: ${i.origin.verified.how || ''}` : 'supplied by someone other than the investigator, and not verified' }, i.origin.verified ? 'supplied, verified' : 'supplied, unverified') : null,
    i.linchpin ? h('span', { class: 'tp-tag', style: 'color:#fff', title: `without this event ${i.linchpin} would lead` }, 'linchpin') : null,
    i.distinguishes && !i.distinguishes.distinguishes ? h('span', { class: 'tp-tag', style: 'color:#7c8798', title: 'the hypotheses that address this score it alike' }, 'does not distinguish') : null,
    i.fresh ? h('span', { class: 'tp-tag', style: `color:${th.fresh}` }, i.revised ? 'revised' : 'new') : null,
    i.movedFrom ? h('span', { class: 'tp-tag', style: `color:${th.fresh}`, title: `was ${fmtTime(i.movedFrom[0], US.s)} to ${fmtTime(i.movedFrom[1], US.s)}` }, 'moved') : null,
    i.clusters.map((c) => h('span', { class: 'tp-tag', style: 'color:#c58af9' }, c.name)));
  const provBlock = (i, full) => h('div', { class: 'tp-prov' }, i.observed
    ? [kv([['Source', i.source.name], ['Origin', (i.origin.label || 'not stated') + (i.origin.supplied ? (i.origin.verified ? `. Supplied; verified by ${i.origin.verified.by || 'someone'}: ${i.origin.verified.how || ''}` : '. Supplied; not verified') : '')], ['Independent sources', `${i.corroboration.n}: ${i.corroboration.sources.join(', ')}`], ['Artifact', i.row.artifact || i.source.artifact], ['SHA-256', i.row.sha256 ? (full ? i.row.sha256 : i.row.sha256.slice(0, 24) + '…') : 'not recorded'],
        ['Clock fix', i.clockOffsetUs ? `${i.clockOffsetUs > 0 ? '−' : '+'}${fmtDuration(Math.abs(i.clockOffsetUs))}. ${i.source.clock.note || ''}` : null]]),
      full && i.row.raw ? h('pre', { class: 'tp-raw' }, i.row.raw) : null]
    : [kv([['Inferred', 'no artifact records this event'], ['Basis', i.row.basis || 'not stated'], ['Confidence', i.row.confidence != null ? String(i.row.confidence) : null]]),
      i.restsOn.length ? h('div', { style: 'margin-top:4px' }, 'Rests on:', i.restsOn.map((j) => evRow(j, null, '◆'))) : h('div', {}, 'No linked evidence.')],
    i.supports.length ? h('div', { style: 'margin-top:4px' }, 'Supports the inference of:', i.supports.map((j) => evRow(j, null, '◇'))) : null);
  const readings = (i) => i.stances.length ? [h('h3', {}, 'How each hypothesis reads this'), i.stances.map((x) => h('div', { style: 'padding:2px 0' },
    h('span', { class: 'tp-tag', style: `color:${x.claim.stance === 'contradict' ? th.contradict : th.support}` }, `${x.id} ${x.claim.stance === 'contradict' ? 'against' : 'for'}: ${x.tier || 'no weight'}`), x.claim.note || '', h('span', { class: 'tp-why' }, x.why)))] : null;
  const bearsOn = (i) => { const list = (s.claimsByEvent.get(i.index) || []).filter((x) => x.kind === 'asset'); return list.length ? [h('h3', {}, 'Bears on these assets'), list.map((x) => h('div', { class: 'tp-asset', onclick: () => openScope({ kind: 'asset', id: x.id }) },
    h('span', { class: 'n' }, x.name), h('span', { class: 'w' }, `${x.claim.stance === 'contradict' ? 'against' : 'for'} compromise, ${tier(tl, x.claim, i.index).tier || 'no weight'}`)))] : null; };
  const raisers = (i) => i.wouldConfirm.length ? [h('h3', {}, 'What would raise confidence'), i.wouldConfirm.map((w) => { const [lab, col] = STATUS[w.status] || STATUS.open;
    return h('div', { style: 'padding:3px 0' }, h('span', { class: 'tp-tag', style: `color:${col}` }, lab), w.what, w.where ? h('span', { class: 'tp-why' }, 'from: ' + w.where) : null); })] : null;
  function relatedNodes() {
    const f = tl.focus(); if (!f.origin) return null;
    const others = [...f.set].filter((i) => i !== tl.view.selected).sort((a, b) => s.tMin[a] - s.tMin[b]);
    const title = f.origin === 'selection' ? `Related to selection (${others.length})` : f.origin === 'cluster' ? `Highlighted cluster (${others.length})` : `Cited by this step (${others.length})`;
    otherEl = h('div', { class: 'tp-split' }, 'Not related: everything else in view is dimmed.');
    return [h('h3', {}, title), others.length ? others.map((i) => evRow(i, f.origin === 'selection' ? f.why.get(i) : null)) : h('div', { style: 'color:#7c8798' }, 'Nothing is linked to this event.'), otherEl];
  }

  // ---- pop-out details: a floating panel, never modal, so every graph control keeps working ----
  const popState = { x: 24, y: 64, w: 470, h: 520 };
  function openPop() {
    if (pop) return renderPop();
    const head = h('div', { class: 'tp-pop-head' }), body = h('div', { class: 'tp-pop-body' });
    pop = h('div', { class: 'tp-pop', style: `left:${popState.x}px;top:${popState.y}px;width:${popState.w}px;height:${popState.h}px` }, head, body);
    pop.head = head; pop.body = body; const pc = corner(pop, [320, 200]); pop.append(pc); root.append(pop); pc.hint();
    let d = null;
    head.addEventListener('pointerdown', (ev) => { if (ev.target.closest('button,label,input')) return; d = { x: ev.clientX - pop.offsetLeft, y: ev.clientY - pop.offsetTop }; head.setPointerCapture(ev.pointerId); });
    head.addEventListener('pointermove', (ev) => { if (!d) return; const b = root.getBoundingClientRect();
      popState.x = Math.max(0, Math.min(b.width - 80, ev.clientX - d.x)); popState.y = Math.max(0, Math.min(b.height - 40, ev.clientY - d.y));
      pop.style.left = popState.x + 'px'; pop.style.top = popState.y + 'px'; });
    head.addEventListener('pointerup', () => { d = null; });
    renderPop(); renderSide();
  }
  function closePop() { if (!pop) return; popState.w = pop.offsetWidth; popState.h = pop.offsetHeight; pop.remove(); pop = null; renderSide(); }
  function renderPop() {
    if (!pop) return;
    const si = tl.view.selected, i = si >= 0 ? tl.info(si) : null;
    const tr = h('input', { type: 'checkbox', checked: tl.view.trace ? '' : null, onchange: () => { trace.checked = tr.checked; tl.setTrace(tr.checked); } });
    const step = (list, end) => { const e = list.find((x) => x.type !== 'correlated') || list[0]; if (e) { tl.select(e[end]); animateTo(...around(tl.info(e[end]))); } };
    pop.head.replaceChildren(h('b', {}, 'Details'),
      h('button', { disabled: !i || !i.causes.length ? '' : null, title: 'Select the direct cause', onclick: () => step(i.causes, 'a') }, '◀ Cause'),
      h('button', { disabled: !i || !i.effects.length ? '' : null, title: 'Select the direct effect', onclick: () => step(i.effects, 'b') }, 'Effect ▶'),
      h('button', { disabled: !i ? '' : null, onclick: () => animateTo(...around(i)) }, 'Zoom to'),
      h('label', { style: 'display:flex;gap:4px;align-items:center;color:#9aa6b8' }, tr, 'Trace chain'),
      h('button', { title: 'Close this panel; details return to the side', onclick: closePop }, 'Dock'));
    if (!i) { pop.body.replaceChildren(h('div', { style: 'color:#7c8798' }, 'Select an event on the timeline. This panel stays open and follows the selection.'), ...(relatedNodes() || [])); return; }
    const res = US.ms, link = (e, other, arrow) => evRow(other, `${e.type}${e.violated ? ' (CONTRADICTED)' : ''}${e.note ? ': ' + e.note : ''}`, arrow);
    pop.body.replaceChildren(...[
      h('div', { style: 'font-size:16px;font-weight:600;color:#fff;margin-bottom:6px' }, (i.id ? i.id + ' · ' : '') + i.label), tags(i),
      kv([['Entity', `${i.entity.name} (${i.entity.type})`], ['Kind', i.kind]]),
      h('h3', {}, 'Provenance'), provBlock(i, true),
      h('h3', {}, 'Time'),
      kv([['Recorded', i.unanchored ? 'no timestamp: bounded by ordering only' : fmtTime(i.raw[0], res) + (i.raw[1] !== i.raw[0] ? ' to ' + fmtTime(i.raw[1], res) : '')],
        ['Interval', `${fmtTime(i.interval[0], res)} to ${fmtTime(i.interval[1], res)}`],
        ['Width', fmtDuration(i.interval[1] - i.interval[0]) + (i.tightenedBy > 1 ? `, tightened ${fmtDuration(i.tightenedBy)} by constraints` : '')],
        ['Known since', Number.isFinite(i.learnedAt) ? fmtTime(i.learnedAt, US.min) : null]]),
      readings(i), bearsOn(i), raisers(i),
      i.row.note ? [h('h3', {}, 'Note'), h('div', {}, i.row.note)] : null,
      i.causes.length || i.effects.length ? [h('h3', {}, 'Direct links'), i.causes.map((e) => link(e, e.a, '←')), i.effects.map((e) => link(e, e.b, '→'))] : null,
      i.stances.length ? [h('h3', {}, 'Hypotheses'), i.stances.map((x) => h('div', { style: `color:${x.claim.stance === 'contradict' ? th.contradict : th.support}` }, `${x.claim.stance === 'contradict' ? 'Contradicts' : 'Supports'} ${x.id}${x.claim.note ? ': ' + x.claim.note : ''}`))] : null,
      relatedNodes(),
    ].flat(Infinity).filter(Boolean));
  }

  // ---- side panel ----
  let lint = lintNarrative(tl);
  const STATE = { support: th.support, contradict: th.contradict, mixed: `linear-gradient(135deg,${th.support} 50%,${th.contradict} 50%)`, silent: 'transparent' };
  const STATE_T = { support: 'supports', contradict: 'contradicts', mixed: 'both supports and contradicts', silent: 'does not address' };
  function lensNodes(st, steps, k) {
    const lensId = tl.view.hypothesis, L = tl.lens(), lens = L && L.kind ? L.label : lensId, story = tl.story(), idx = tl.cited(), r = lensId ? relevance(tl, idx, lensId) : null, out = [];
    const rd = (cl, i) => `${cl.stance === 'contradict' ? 'contradicts' : 'supports'} ${lens}, ${tier(tl, cl, i).tier || 'no weight'}${cl.note ? ': ' + cl.note : ''}`;
    if (r) {
      const n = idx.length, stanceOf = new Map([...r.support.map((x) => [x.i, x]), ...r.contradict.map((x) => [x.i, x])]);
      const also = Array.isArray(st.window) ? omitted(tl, lensId, st.window[0], st.window[1], new Set(idx)) : [];
      const other = st.hypothesis && st.hypothesis !== lens;
      out.push(h('div', { class: 'tp-lens' },
        h('div', {}, h('b', { style: 'color:#fff' }, `Reading this step as ${lens}. `),
          n ? `Of the ${n} event${n === 1 ? '' : 's'} cited here, ` : 'This step cites no events. ',
          n ? [h('span', { style: `color:${th.support}` }, `${r.support.length} support it`), ', ', h('span', { style: `color:${th.contradict}` }, `${r.contradict.length} contradict it`), `, and ${r.silent.length} it does not address.`] : null),
        other ? h('div', { style: 'color:#e0b34a;margin-top:3px' }, `This step was written for ${st.hypothesis}; its text argues that case, not ${lens}.`) : null,
        tl.view.lensPinned ? h('div', { style: 'margin-top:3px;color:#9aa6b8' }, `${lens} stays on as you step. `, h('a', { onclick: () => { tl.followStory(); hypSel.value = tl.view.hypothesis || ''; } }, 'Follow the walkthrough instead')) : null,
        L && L.kind ? null : h('div', { style: 'margin-top:3px' }, story.id === 'main' ? h('a', { onclick: () => switchStory('hyp:' + lensId) }, `See how ${lens} argues this`) : h('a', { onclick: () => switchStory('main') }, 'Return to the investigation at this point'))));
      out.push(h('div', { style: 'margin-top:8px' }, idx.map((i) => { const c = stanceOf.get(i);
        return evRow(i, c ? rd(c.claim, i) : `${lens} does not address this`); })));
      if (also.length) out.push(h('div', { class: 'tp-split' }, `Also relevant to ${lens} in this period, not cited by this step (${also.length}):`,
        also.slice(0, 8).map((c) => evRow(c.i, rd(c.claim, c.i))), also.length > 8 ? h('div', {}, `and ${also.length - 8} more`) : null));
      const states = stepStates(tl, steps, lensId), nx = states.findIndex((x, j) => j > k && x !== 'silent');
      out.push(h('div', { class: 'tp-strip', title: `Which steps bear on ${lens}` }, states.map((x, j) => h('i', { class: j === k ? 'cur' : '', style: `background:${STATE[x]}`, title: `${steps[j].title}: ${STATE_T[x]} ${lens}`, onclick: () => go(j) })),
        nx >= 0 ? h('button', { style: 'margin-left:6px', onclick: () => go(nx) }, `Next step relevant to ${lens} ›`) : h('span', { style: 'color:#7c8798;margin-left:6px' }, `no later step bears on ${lens}`)));
    } else out.push(h('div', { style: 'margin-top:8px' }, idx.map((i) => evRow(i))));
    if (idx.length && tl.hyp.length > 1) {
      const m = matrix(tl, idx), cell = (v) => h('td', { style: `color:${v === 'contradict' ? th.contradict : v ? th.support : '#4a5567'}`, title: v ? v + 's' : 'does not address' }, v === 'contradict' ? '−' : v ? '+' : '·');
      out.push(h('details', {}, h('summary', { style: 'cursor:pointer;color:#9aa6b8;margin-top:8px' }, 'How each hypothesis reads these events'),
        h('table', { class: 'tp-mx' }, h('tr', {}, h('th', {}, ''), m.hypotheses.map((id) => h('th', { style: id === lens ? 'color:#fff' : '' }, id))),
          m.rows.map((row) => h('tr', {}, h('td', {}, s.rows[row.i].id || '·'), row.cells.map(cell))))));
    }
    return out;
  }
  // ---- the scope page: the same parts at every scope (ADR 0003) ----------------------------------
  const chip = (status) => h('span', { class: 'tp-chip', style: `color:${th.status[status]};border-color:${th.status[status]}` }, ASSET[status].label);
  function openScope(scope) {
    if (!tl.pushScope(scope)) return;
    const st = tl.steps()[tl.view.step], L = tl.lens();
    hypSel.replaceChildren(...hypItems().map(([v, t]) => h('option', { value: v }, t))); hypSel.value = tl.view.hypothesis || '';
    if (st) enter(st); else if (L && L.byEvent.size) animateTo(...extent([...L.byEvent.keys()])); 
  }
  const backScope = () => { if (tl.popScope()) { const st = tl.steps()[tl.view.step]; if (st && st.view) setMode(st.view); } };
  const assetRow = (a) => h('div', { class: 'tp-asset', title: a.text, onclick: () => openScope({ kind: 'asset', id: a.entity.id }) }, chip(a.status), h('span', { class: 'n' }, a.entity.name || a.entity.id),
    h('span', { class: 'w' }, a.since != null ? 'since ' + fmtTime(a.since, US.min) : a.claims ? `${a.claims} claim${a.claims === 1 ? '' : 's'}` : ''));
  const partLine = (o) => `${o.direct} direct, ${o.correlated} correlated, ${o.suspected} suspected`;
  function scopeNodes() {
    const sc = tl.scopes(); if (!sc.lenses.size) return { crumb: null, page: null };
    const scope = tl.scope(), path = tl.scopePath(), all = [...sc.assess.values()].sort((a, b) => b.rank - a.rank || (a.since ?? Number.MAX_VALUE) - (b.since ?? Number.MAX_VALUE));
    const crumb = h('div', { class: 'tp-crumb' }, tl.scopeStack.length ? h('button', { title: 'Back to exactly where you were', onclick: backScope }, '‹ Back') : null,
      path.map((pt, k) => [k ? '›' : null, k === path.length - 1 ? h('b', {}, pt.label) : h('a', { onclick: () => { tl.setScope(pt.kind === 'case' ? { kind: 'case' } : { kind: pt.kind, id: pt.id }); const st = tl.steps()[tl.view.step]; if (st) enter(st); } }, pt.label)]));
    let q, ans, standing = null, inside = null, open = null;
    const pr = tl.progress(scope), whole = tl.progress(), lpEvents = linchpins(tl).events;
    const progress = h('div', { style: 'margin-top:8px;color:#9aa6b8;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center' },
      h('span', { title: 'Steps and pages you have been on, in this browser tab' }, scope.kind === 'case' ? `${whole.read} of ${whole.total} read` : `${pr.read} of ${pr.total} read here · ${whole.read} of ${whole.total} in the case`),
      whole.skipped ? h('span', { title: 'Assets with no evidence that were watched: reading through passes over them' }, `${whole.skipped} skipped`) : null,
      h('label', { style: 'display:flex;gap:5px;align-items:center' }, 'Read', sel([['earliest', 'in order of compromise'], ['worst', 'worst first']], tl.view.readOrder || 'earliest', (v) => tl.setReadOrder(v))));
    const unread = (a) => { const p = tl.progress({ kind: 'asset', id: a.entity.id }); return p.total && p.read < p.total; };
    const rowU = (a) => { const r = assetRow(a); if (unread(a)) r.append(h('span', { title: 'Not read yet', style: `color:${th.fresh}` }, '●')); return r; };
    // A long list gets a box to narrow it. It filters the rows in place, so typing keeps its focus.
    const listOf = (items) => { const rows = items.map((a) => { const r = rowU(a); r.dataset.k = `${a.entity.name || ''} ${a.entity.id} ${a.label}`.toLowerCase(); return r; });
      if (rows.length <= 12) return rows;
      const box = h('input', { type: 'search', placeholder: `Filter ${rows.length} assets by name or status`, style: 'width:100%;margin:4px 0', oninput: () => { const v = box.value.trim().toLowerCase(); for (const r of rows) r.style.display = !v || r.dataset.k.includes(v) ? '' : 'none'; } });
      return [box, rows]; };
    const attention = (items) => { const need = items.filter((a) => a.status === 'disputed' || a.status === 'not-assessable' || [...a.byEvent.keys()].some((i) => lpEvents.has(i)));
      return need.length ? [h('h3', {}, 'Needs attention'), need.map((a) => { const r = rowU(a); r.title = a.status === 'disputed' ? 'Strong evidence points both ways' : a.status === 'not-assessable' ? 'Nothing watched it for the whole incident window' : 'Holds evidence the leading explanation depends on'; return r; })] : null; };
    const coverage = (items) => h('details', {}, h('summary', { style: 'cursor:pointer;color:#9aa6b8;margin-top:8px' }, 'What watched each asset'),
      h('table', { class: 'tp-mx' }, h('tr', {}, h('th', {}, 'Asset'), h('th', {}, 'Sources'), h('th', {}, 'Gaps in window'), h('th', {}, 'Coverage')),
        items.map((a) => h('tr', { title: a.sources.map((x) => x.name || x.id).join(', ') || 'no source' }, h('td', {}, a.entity.name || a.entity.id), h('td', {}, String(a.sources.length)), h('td', {}, String(a.gaps.length)),
          h('td', { style: `color:${a.coverage === 'full' ? th.support : a.coverage === 'partial' ? '#e0b34a' : th.contradict}` }, a.coverage === 'full' ? 'whole window' : a.coverage === 'partial' ? 'gaps' : 'none')))));
    if (scope.kind === 'case') {
      const lp = linchpins(tl), lead = tl.hyp.find((x) => x.id === lp.leader), counts = {}; for (const a of all) counts[a.status] = (counts[a.status] || 0) + 1;
      q = 'What happened?';
      ans = lead ? [`Leading explanation: ${lead.id}, ${lead.name}.`, lp.events.size ? ` Its lead depends on ${[...lp.events.keys()].map((i) => s.rows[i].id).slice(0, 3).join(', ')}.` : ''] : 'No hypotheses are recorded.';
      standing = h('div', { style: 'margin-top:6px;display:flex;flex-wrap:wrap;gap:4px 6px' }, Object.keys(ASSET).filter((k) => counts[k]).map((k) => h('span', {}, chip(k), ` ${counts[k]}`)));
      const loose = all.filter((a) => a.entity.scope == null && (a.claims || a.status === 'not-assessable'));
      inside = [h('h3', {}, 'What is inside'), [...sc.lenses.values()].filter((l) => l.kind === 'group').map((l) => h('div', { class: 'tp-asset', onclick: () => openScope({ kind: 'group', id: l.key }) }, chip(l.worst), h('span', { class: 'n' }, l.label), h('span', { class: 'w' }, `${l.members.length} assets`))),
        loose.length ? [h('div', { class: 'tp-split' }, 'Not in a group:'), listOf(loose)] : null, attention(all), coverage(all)];
      const na = all.filter((a) => a.status === 'not-assessable');
      open = na.length ? [h('h3', {}, 'What is open'), h('div', { style: 'color:#9aa6b8' }, `${na.length} asset${na.length === 1 ? '' : 's'} cannot be assessed: nothing points to compromise, and nothing watched ${na.length === 1 ? 'it' : 'them'} for the whole incident window.`)] : null;
    } else if (scope.kind === 'group') {
      const L = tl.lens(); if (!L) return { crumb, page: null };
      q = L.question; ans = L.answer; const t = tally(tl, L.id);
      standing = h('div', { style: 'color:#9aa6b8;margin-top:4px' }, `For compromise: ${partLine(t.for)}. Against: ${partLine(t.against)}. ${t.sources} independent sources.`);
      inside = [h('h3', {}, 'What is inside'), listOf([...L.members].sort((a, b) => b.rank - a.rank)), attention(L.members), coverage(L.members)];
    } else {
      const a = sc.assess.get(s.entities.idx(scope.id)); if (!a) return { crumb, page: null };
      const L = tl.lens(), t = L ? tally(tl, L.id) : null, name = a.entity.name || a.entity.id;
      q = `Is ${name} compromised?`; ans = [chip(a.status), ' ', a.text];
      standing = t ? h('div', { style: 'color:#9aa6b8;margin-top:4px' }, `For: ${partLine(t.for)}. Against: ${partLine(t.against)}. ${t.sources} independent source${t.sources === 1 ? '' : 's'}.` + (t.directUnverified ? ` ${t.directUnverified} of ${t.directFor} direct claims rest on unverified supplied data.` : '')) : null;
      const ev = [...a.byEvent].sort((x, y) => s.tMin[x[0]] - s.tMin[y[0]]);
      inside = ev.length ? [h('h3', {}, `Evidence (${ev.length})`), ev.map(([i, c]) => evRow(i, `${c.stance === 'contradict' ? 'against' : 'for'} compromise, ${tier(tl, c, i).tier || 'no weight'}${c.note ? ': ' + c.note : ''}`))] : null;
      const want = ev.flatMap(([i]) => (s.rows[i].wouldConfirm || []).filter((w) => w.status !== 'obtained').map((w) => ({ i, w })));
      open = a.gaps.length || want.length ? [h('h3', {}, 'What is open'),
        a.gaps.map((g) => h('div', { class: 'tp-cite', onclick: () => { const p = (g.t1 - g.t0) * 0.5; animateTo(g.t0 - p, g.t1 + p); } }, h('i', { class: 'tp-sw', style: `background:${gapColor(th, g)}` }), h('div', {}, h('div', {}, `${gapLabel(g)}: ${g.sourceName}`), h('div', { class: 'tp-why' }, g.reason || '')))),
        want.map(({ i, w }) => h('div', { style: 'padding:3px 0' }, h('span', { class: 'tp-tag', style: 'color:#e0b34a' }, w.status || 'open'), `${w.what} (for ${s.rows[i].id})`, w.where ? h('span', { class: 'tp-why' }, 'from: ' + w.where) : null))] : null;
      if (a.window.assumed) open = [open, h('div', { class: 'tp-why', style: 'margin-top:4px' }, 'The incident window was not stated; it is assumed from the earliest and latest claimed evidence.')];
    }
    return { crumb, page: h('div', { class: 'tp-sec' }, h('div', { class: 'tp-q' }, q), h('div', { class: 'tp-ans' }, ans), standing, progress, inside, open) };
  }
  function renderSide() {
    const story = tl.story(), steps = tl.steps(), k = tl.view.step, st = steps[k];
    otherEl = null;
    const nav = h('div', { class: 'tp-nav' },
      h('button', { onclick: prev, title: 'Previous step, or the scope before this one' }, '‹ Prev'),
      (() => { const rd = tl.reading(), at = tl.readIndex(), nx = reads() ? rd.items[at + 1] : null, last = k >= steps.length - 1 && steps.length > 0 || (!steps.length && reads());
        const label = k < 0 && steps.length ? 'Start walkthrough ›' : !last ? 'Next ›' : nx ? `Next: ${nx.label} ›` : 'End of the case';
        return h('button', { disabled: last && !nx ? '' : null, onclick: next, title: last && nx ? 'Carry on reading into the next scope' : '' }, label); })(),
      h('span', {}, k < 0 ? `${steps.length} steps` : `${k + 1} / ${steps.length}`), k >= 0 ? h('button', { onclick: () => tl.leaveStep(), title: 'Keep the view, drop the step focus' }, 'Explore freely') : null);
    const picker = tl.stories.length > 1 ? h('label', { style: 'display:flex;gap:6px;align-items:center;color:#9aa6b8;margin-bottom:6px' }, 'Walkthrough',
      sel([...tl.stories, ...(tl.stories.includes(story) ? [] : [story])].map((x) => [x.id, x.name + (x.generated ? ' (generated)' : '')]), story.id, (id) => { if (tl.scope().kind !== 'case') tl.setScope({ kind: 'case' }); switchStory(id); })) : null;
    const scopeView = scopeNodes(), hasNarr = steps.length || s.meta.blurb || picker || scopeView.crumb;
    const intro = story.generated ? (story.steps.length ? `A walkthrough built from what ${lensName(story.hypothesis)} claims about the evidence, in time order, ending with what limits it.` : story.name) : s.meta.blurb || '';
    pinEl.style.display = hasNarr ? '' : 'none';
    if (hasNarr) {
      const keep = pinEl.querySelector('.tp-pin-text'), was = keep && keep.dataset.k === story.id + '#' + k ? keep.scrollTop : 0;
      const title = h('div', { class: 'tp-step-title', title: pinState.shut ? 'Open the narrative' : 'Fold the narrative to this line', onclick: () => { pinState.shut = !pinState.shut; renderSide(); } }, st ? st.title : story.id === 'main' ? 'Narrative' : story.name);
      const text = h('div', { class: 'tp-pin-text' },
        st ? [h('div', { class: 'tp-step-text' }, st.text),
          st.generated ? h('div', { style: 'margin-top:4px;color:#7c8798' }, 'Generated from the recorded claims; nobody wrote this text.') : null,
          st.asOf != null ? h('div', { style: 'margin-top:6px;color:#e0b34a' }, `Showing only evidence known by ${fmtTime(st.asOf, US.min)} UTC`) : null]
          : h('div', { class: 'tp-step-text' }, intro));
      text.dataset.k = story.id + '#' + k;
      pinEl.replaceChildren(...[scopeView.crumb, picker ? h('div', { class: 'tp-pin-pick' }, picker) : null,
        h('div', { class: 'tp-pin-top' }, title, h('button', { title: pinState.shut ? 'Open the narrative' : 'Fold the narrative to its title', 'aria-expanded': String(!pinState.shut), onclick: () => { pinState.shut = !pinState.shut; renderSide(); } }, pinState.shut ? '▸' : '▾')),
        text, steps.length || reads() ? nav : null].filter(Boolean));
      text.scrollTop = was;
    }
    fitPin();
    const stepEvidence = st ? h('div', { class: 'tp-sec' }, h('h3', {}, 'This step'),
      st.children ? h('div', {}, st.children.map((id) => { const a = tl.scopes().assess.get(s.entities.idx(id)); return a ? assetRow(a) : null; })) : null,
      lensNodes(st, steps, k)) : null;

    let detail = null;
    if (tl.view.selected >= 0) {
      const i = tl.info(tl.view.selected);
      detail = h('div', { class: 'tp-sec' }, h('h3', {}, 'Selected event'),
        h('div', { style: 'font-weight:600;color:#fff;margin-bottom:5px' }, (i.id ? i.id + ' · ' : '') + i.label), tags(i),
        provBlock(i, false),
        kv([['Entity', i.entity.name], ['When', i.interval[1] - i.interval[0] > 2 * US.s ? `${fmtTime(i.interval[0])} to ${fmtTime(i.interval[1])}` : fmtTime((i.interval[0] + i.interval[1]) / 2, US.ms)]]),
        i.wouldConfirm.length ? h('div', { style: 'margin-top:4px;color:#e0b34a' }, `${i.wouldConfirm.filter((w) => (w.status || 'open') !== 'obtained').length} item(s) would raise confidence`) : null,
        h('div', { class: 'tp-nav' }, h('button', { class: pop ? 'on' : '', onclick: () => (pop ? closePop() : openPop()) }, pop ? 'Details open' : 'Open details'),
          h('button', { onclick: () => animateTo(...around(i)) }, 'Zoom to event'), h('button', { onclick: () => tl.select(-1) }, 'Clear')));
    }
    const rn = pop ? null : relatedNodes();
    const related = rn && tl.focus().origin !== 'step' ? h('div', { class: 'tp-sec' }, rn) : null;

    const clusters = s.clusters.length ? h('div', { class: 'tp-sec' }, h('h3', {}, `Clusters (${s.clusters.length})`), s.clusters.map((c) =>
      h('div', { class: 'tp-hyp' + (tl.view.cluster === c.id ? ' on' : ''), title: c.note || '', onclick: () => { if (tl.view.cluster === c.id) tl.selectCluster(null); else { tl.selectCluster(c.id); if (c.idx.length) animateTo(...extent(c.idx)); } } },
        h('div', { style: 'font-weight:600' }, c.name), h('div', { style: 'color:#9aa6b8' }, `${c.idx.length} events` + (c.note ? ' · ' + c.note : ''))))) : null;

    // Evidence gaps, most serious class first; click to go there.
    const rank = (g) => (g.kind === 'detected' ? 0 : g.cause === 'tamper' ? 1 : 2);
    const uniq = new Map(); for (const g of tl.gaps) { const key = `${g.kind}|${g.source || tl.pivot.lanes[g.lane].key}|${g.t0}|${g.t1}`; if (!uniq.has(key)) uniq.set(key, { ...g, lanes: 1 }); else uniq.get(key).lanes++; }
    const gl = [...uniq.values()].sort((a, b) => rank(a) - rank(b) || a.t0 - b.t0);
    const gapSec = gl.length ? h('div', { class: 'tp-sec' }, h('h3', {}, `Evidence gaps (${gl.length})`), gl.map((g) => {
      const pad = (g.t1 - g.t0) * 0.6;
      return h('div', { class: 'tp-cite', title: g.reason, onclick: () => animateTo(Math.max(g.t0 - pad, s.range[0]), Math.min(g.t1 + pad, s.range[1])) },
        h('i', { class: 'tp-sw', style: `background:${gapColor(th, g)};min-width:10px;margin-top:4px` }),
        h('span', {}, h('b', { style: `color:${gapColor(th, g)};font-weight:600` }, gapLabel(g).toLowerCase()), ` · ${g.sourceName || tl.pivot.lanes[g.lane].label} · ${fmtDuration(g.t1 - g.t0)}`, h('div', { style: 'color:#7c8798' }, fmtTime(g.t0, US.min) + (g.lanes > 1 ? ` · ${g.lanes} lanes` : ''))));
    })) : null;

    // Collection plan: every outstanding item that would raise confidence in some event.
    const plan = []; s.rows.forEach((row, i) => (row.wouldConfirm || []).forEach((w) => plan.push({ i, w, st: w.status || 'open' })));
    const orderSt = { open: 0, requested: 1, unavailable: 2, obtained: 3 };
    plan.sort((a, b) => (orderSt[a.st] ?? 0) - (orderSt[b.st] ?? 0) || s.tMin[a.i] - s.tMin[b.i]);
    const planSec = plan.length ? h('div', { class: 'tp-sec' }, h('h3', {}, `Collection plan (${plan.filter((p) => p.st !== 'obtained').length} outstanding)`), plan.map((p) => { const [lab, col] = STATUS[p.st] || STATUS.open;
      return h('div', { class: 'tp-cite', onclick: () => tl.select(p.i) }, h('i', {}, s.rows[p.i].id || '·'), h('span', {}, h('span', { class: 'tp-tag', style: `color:${col}` }, lab), p.w.what, p.w.where ? h('span', { class: 'tp-why' }, 'from: ' + p.w.where) : null)); })) : null;

    const maxW = Math.max(1, ...tl.hyp.map((x) => x.support + x.contradict)), lp = linchpins(tl);
    const hyps = tl.hyp.length ? h('div', { class: 'tp-sec' }, h('h3', {}, 'Competing hypotheses'), h('div', { style: 'color:#7c8798;margin-bottom:6px' }, 'Choose one to read the evidence through it. It stays on while you step, and the view hides what it makes no claim about (View menu).'), tl.hyp.map((x) =>
      h('div', { class: 'tp-hyp' + (tl.view.hypothesis === x.id ? ' on' : ''), onclick: () => { tl.setHypothesis(tl.view.hypothesis === x.id ? null : x.id); hypSel.value = tl.view.hypothesis || ''; } },
        h('div', { style: 'font-weight:600' }, `${x.id} · ${x.name}`),
        h('div', { class: 'tp-hbar' }, h('div', { style: `width:${x.support / maxW * 100}%;background:${th.support}` }), h('div', { style: `width:${x.contradict / maxW * 100}%;background:${th.contradict}` })),
        h('div', { style: 'color:#9aa6b8' }, `support ${x.support.toFixed(1)} · contradict ${x.contradict.toFixed(1)} · ${x.unexplained.length} key events not addressed`),
        (() => { const t = tally(tl, x.id), part = (o) => `${o.direct} direct, ${o.correlated} correlated, ${o.suspected} suspected`;
          return [h('div', { style: 'color:#9aa6b8' }, `For: ${part(t.for)}. Against: ${part(t.against)}. ${t.sources} independent source${t.sources === 1 ? '' : 's'}.` + (t.unweighted ? ` ${t.unweighted} attached with no weight.` : '')),
            t.directUnverified ? h('div', { style: `color:${th.supplied}` }, `${t.directUnverified} of its ${t.directFor} direct claims rest on supplied data that has not been verified.`) : null]; })(),
        lp.leader === x.id && lp.events.size ? h('div', { style: 'color:#fff' }, `Its lead depends on ${[...lp.events.keys()].slice(0, 4).map((i) => s.rows[i].id).join(', ')}${lp.events.size > 4 ? ' and others' : ''}.`) : null,
        lp.leader === x.id && lp.withoutSupplied ? h('div', { style: `color:${th.supplied}` }, `Without the supplied data, ${lp.withoutSupplied} would lead.`) : null))) : null;

    const data = (tl.issues || []).filter((l) => l.level !== 'info');
    const issues = lint.filter((l) => l.level !== 'info'), unc = lint.filter((l) => l.level === 'info');
    const lintSec = h('div', { class: 'tp-sec' }, h('h3', {}, 'Checks'),
      data.map((l) => h('div', { class: 'tp-lint ' + l.level, title: l.path }, l.message)),
      issues.map((l) => h('div', { class: 'tp-lint ' + l.level }, l.message)),
      !data.length && !issues.length ? h('div', { class: 'tp-lint' }, 'The dataset is well formed, and every step cites evidence that exists, was known at the time, and lies in its window.') : null,
      unc.length ? h('details', {}, h('summary', { style: 'cursor:pointer;color:#9aa6b8' }, `${unc.length} key events never mentioned`), unc.map((l) => h('div', { class: 'tp-lint' }, l.message.replace('key event ', '').replace(' is never mentioned in the narrative', '')))) : null);

    const sw = (c, t, extra = '') => h('span', {}, h('i', { class: 'tp-sw', style: `background:${c};${extra}` }), t);
    const legend = h('div', { class: 'tp-sec' }, h('h3', {}, 'Legend'), h('div', { class: 'tp-legend' },
      th.sev.map((c, i) => sw(c, 'sev ' + i)), sw('transparent', 'inferred', 'border:1.6px solid #9aa6b8;border-radius:50%'), sw('#9aa6b855', 'time uncertainty', 'width:22px;height:6px;border:1px solid #9aa6b8'),
      sw(th.edge, 'causal / order link', 'height:2px;width:18px'), sw(th.prov, 'provenance link', 'height:2px;width:18px'),
      sw(th.gapDeclared, 'evidence destroyed'), sw(th.gapBenign, 'lost / not collected / unknown'), sw(th.gapDetected, 'unexplained silence'), sw('transparent', 'direct', `border:3.5px solid ${th.support};border-radius:50%`), sw('transparent', 'correlated', `border:1.6px solid ${th.support};border-radius:50%`), sw('transparent', 'suspected', `border:1.6px dotted ${th.support};border-radius:50%`), sw(th.contradict, 'same rings in this colour: against'), sw('transparent', 'supplied, unverified (filled when verified)', `border:1.6px solid ${th.supplied}`), sw('transparent', 'not addressed by the hypothesis', 'border:1.6px dashed #7c8798;border-radius:50%'), sw('transparent', 'new since last seen', `border:1.6px solid ${th.fresh}`), sw(th.conflict, 'contradiction')));
    const scoped = tl.scope().kind !== 'case';
    sideBody.replaceChildren(...[scopeView.page, stepEvidence, detail, related, scoped ? null : clusters, scoped ? null : gapSec, scoped ? null : planSec, scoped ? null : hyps, scoped ? null : lintSec, legend].filter(Boolean));
    active().invalidate();
  }

  const off = tl.on((what) => {
    if (what === 'data') { s = tl.store; lint = lintNarrative(tl); }
    if (what === 'data' || what === 'scope' || what === 'hypothesis') hypSel.replaceChildren(...hypItems().map(([v, t]) => h('option', { value: v }, t)));
    if (what !== 'view') { renderSide(); renderPop(); renderNote(); syncMenu(); syncNav(); trace.checked = tl.view.trace; hypSel.value = tl.view.hypothesis || ''; pivotSel.value = tl.view.pivot; }
    if (what === 'engine') engSel.value = tl.engine.name;
  });
  const onKey = (ev) => { const t = ev.target.tagName; if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return; if (ev.key === 'q' || ev.key === 'Q') tl.setQuiet({ hide: !tl.view.quiet.hide }); else if (ev.key === 'ArrowRight') next(); else if (ev.key === 'ArrowLeft') prev(); else if (ev.key === 'Escape') tl.select(-1); };
  window.addEventListener('keydown', onKey);
  setMode(opts.mode === '3d' ? '3d' : '2d'); placeSide(); renderSide(); renderNote(); syncMenu(); syncNav();
  const pinRO = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitPin()) : null; if (pinRO) pinRO.observe(side);

  return {
    setMode, go, next, prev, setStory: switchStory, openScope, backScope, detachPanel: detachSide, dockPanel: dockSide, animateTo, openDetails: openPop, closeDetails: closePop, renderer2d: r2, get renderer3d() { return r3; },
    destroy() { cancelAnimationFrame(anim); off(); if (pinRO) pinRO.disconnect(); document.removeEventListener('click', closeMenu); window.removeEventListener('keydown', onKey); r2.destroy(); if (r3) r3.destroy(); el.replaceChildren(); },
  };
}
