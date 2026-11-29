// Optional viewer: toolbar, 2D/3D stage, narrative walkthrough, provenance panel, hypothesis board.
// Everything here uses only the public Timeline and renderer APIs; applications can replace it.
import { Canvas2DRenderer, fmtCount } from '../render/canvas2d.js';
import { WebGL3DRenderer } from '../render/webgl3d.js';
import { lintNarrative } from '../analysis/narrative.js';
import { fmtTime, fmtDuration, US } from '../core/time.js';
import { DARK, gapColor, gapLabel } from '../render/theme.js';

const CSS = `
.tp-root{display:flex;flex-direction:column;height:100%;background:#0e1116;color:#d6dde8;font:12px/1.45 ui-sans-serif,system-ui,sans-serif}
.tp-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:7px 10px;background:#151a22;border-bottom:1px solid #1e2530}
.tp-bar label{display:flex;gap:5px;align-items:center;color:#9aa6b8;white-space:nowrap}
.tp-bar select,.tp-bar input[type=search],.tp-bar button,.tp-side button{background:#0e1116;color:#d6dde8;border:1px solid #2a3342;border-radius:5px;padding:3px 7px;font:inherit}
.tp-bar button:hover,.tp-side button:hover{border-color:#58a6c9;cursor:pointer}
.tp-seg{display:flex}.tp-seg button{border-radius:0}.tp-seg button:first-child{border-radius:5px 0 0 5px}.tp-seg button:last-child{border-radius:0 5px 5px 0;border-left:0}
.tp-seg button.on{background:#58a6c9;color:#0e1116;border-color:#58a6c9}
.tp-stat{margin-left:auto;color:#7c8798;font-variant-numeric:tabular-nums;white-space:nowrap}
.tp-main{flex:1;display:flex;min-height:0}
.tp-stage{flex:1;position:relative;min-width:0;overflow:hidden}
.tp-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.tp-tip{position:absolute;pointer-events:none;background:#151a22;border:1px solid #2a3342;border-radius:6px;padding:6px 8px;max-width:340px;box-shadow:0 4px 16px #0008;display:none;z-index:5}
.tp-tip b{color:#fff}.tp-tip .d{color:#9aa6b8}
.tp-help{position:absolute;right:8px;bottom:6px;color:#7c8798;pointer-events:none;background:#0e1116cc;padding:2px 7px;border-radius:4px}
.tp-side{width:360px;flex:none;overflow:auto;background:#12161d;border-left:1px solid #1e2530}
.tp-sec{padding:10px 12px;border-bottom:1px solid #1e2530}
.tp-sec h3{margin:0 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#7c8798;font-weight:600}
.tp-step-title{font-size:15px;font-weight:600;color:#fff;margin:2px 0 6px}
.tp-step-text{color:#c3ccd9;font-size:13px;line-height:1.5}
.tp-nav{display:flex;gap:6px;align-items:center;margin-top:9px}.tp-nav span{color:#7c8798;margin:0 auto 0 4px}
.tp-cite{display:flex;gap:6px;padding:3px 0;cursor:pointer;color:#c3ccd9}.tp-cite:hover{color:#fff}
.tp-cite i{font-style:normal;color:#58a6c9;min-width:30px;font-variant-numeric:tabular-nums}
.tp-kv{display:grid;grid-template-columns:96px 1fr;gap:2px 8px}.tp-kv dt{color:#7c8798}.tp-kv dd{margin:0;word-break:break-word}
.tp-tag{display:inline-block;padding:0 6px;border-radius:9px;border:1px solid;font-size:11px;margin-right:4px}
.tp-hyp{padding:6px 8px;border:1px solid #2a3342;border-radius:6px;margin-bottom:6px;cursor:pointer}.tp-hyp.on{border-color:#58a6c9;background:#151c26}
.tp-hbar{display:flex;height:6px;border-radius:3px;overflow:hidden;background:#1e2530;margin:5px 0 3px}
.tp-lint{color:#9aa6b8;padding:2px 0}.tp-lint.warn{color:#e0b34a}.tp-lint.error{color:#f0524f}
.tp-legend{display:flex;flex-wrap:wrap;gap:4px 12px;color:#9aa6b8}.tp-legend span{display:flex;align-items:center;gap:5px}
.tp-sw{width:10px;height:10px;display:inline-block}
@media(max-width:900px){.tp-main{flex-direction:column}.tp-side{width:auto;max-height:45%;border-left:0;border-top:1px solid #1e2530}}
`;

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};

/**
 * @param {HTMLElement} el
 * @param {import('../core/timeline.js').Timeline} tl
 * @returns {{destroy():void, setMode(m:'2d'|'3d'):void}}
 */
export function mountViewer(el, tl, opts = {}) {
  if (!document.getElementById('tp-css')) document.head.append(h('style', { id: 'tp-css' }, CSS));
  const s = tl.store, th = DARK;
  let mode = '2d', anim = 0, r3 = null;

  const c2 = h('canvas'), c3 = h('canvas'), ov = h('canvas', { style: 'pointer-events:none' }), tip = h('div', { class: 'tp-tip' }), help = h('div', { class: 'tp-help' });
  const stage = h('div', { class: 'tp-stage' }, c2, c3, ov, tip, help);
  const side = h('aside', { class: 'tp-side' });
  const stat = h('span', { class: 'tp-stat' });
  const b2 = h('button', { onclick: () => setMode('2d') }, '2D'), b3 = h('button', { onclick: () => setMode('3d') }, '3D');
  const sel = (items, cur, fn) => { const e = h('select', { onchange: () => fn(e.value) }, items.map(([v, t]) => h('option', { value: v, selected: v === cur ? '' : null }, t))); return e; };
  const pivotSel = sel([['entity', 'entity'], ['source', 'evidence source'], ['kind', 'event kind'], ['group', 'group']], tl.view.pivot, (v) => tl.setPivot(v));
  const hypSel = sel([['', 'none'], ...s.hypotheses.map((x) => [x.id, `${x.id}: ${x.name}`])], tl.view.hypothesis || '', (v) => tl.setHypothesis(v || null));
  const engSel = sel([['wasm', 'WASM (Rust)'], ['js', 'JavaScript']], tl.engine.name, async (v) => { try { await tl.setEngine(v); } catch (e) { engSel.value = tl.engine.name; } });
  const skew = h('input', { type: 'checkbox', checked: '', onchange: () => tl.setSkew(skew.checked) });
  const inf = h('input', { type: 'checkbox', onchange: () => tl.setFilter({ hideInferred: inf.checked }) });
  const search = h('input', { type: 'search', placeholder: 'filter text', size: 12, oninput: () => tl.setFilter({ text: search.value }) });
  const bar = h('div', { class: 'tp-bar' },
    h('div', { class: 'tp-seg' }, b2, b3),
    h('label', {}, 'Lanes by', pivotSel), h('label', {}, 'Hypothesis', hypSel),
    h('label', { title: 'Apply per-source clock offsets. Turn off to see what the raw timestamps claim.' }, skew, 'Correct clocks'),
    h('label', {}, inf, 'Hide inferred'), search,
    h('label', {}, 'Engine', engSel), h('button', { onclick: () => { tl.leaveStep(); tl.fit(); } }, 'Fit all'), stat);
  const root = h('div', { class: 'tp-root' }, bar, h('div', { class: 'tp-main' }, stage, side));
  el.replaceChildren(root);

  const r2 = new Canvas2DRenderer(c2, tl);
  const onFrame = (ms, sc) => {
    const conf = tl.stats.conflicts.length;
    stat.textContent = `${fmtCount(s.n)} events · ${sc.marks.length + sc.pins.length} drawn individually · ${tl.engine.name} · ${ms.toFixed(1)} ms/frame` + (conf ? ` · ${conf} contradicted` : '');
  };
  r2.onFrame = onFrame;

  function setMode(m) {
    if (m === '3d' && !r3) { try { r3 = new WebGL3DRenderer(c3, ov, tl); r3.onFrame = onFrame; } catch (e) { help.textContent = e.message; m = '2d'; } }
    mode = m; b2.classList.toggle('on', m === '2d'); b3.classList.toggle('on', m === '3d');
    c2.style.display = m === '2d' ? '' : 'none'; c3.style.display = ov.style.display = m === '3d' ? '' : 'none';
    r2.enabled = m === '2d'; if (r3) r3.enabled = m === '3d';
    help.textContent = m === '2d' ? 'wheel: zoom · drag: pan and scroll · click: inspect · double-click: zoom in'
      : 'drag: orbit · wheel: zoom time · shift-drag: pan time · ctrl-wheel: distance · click: inspect';
    (m === '2d' ? r2 : r3).invalidate();
  }

  // ---- interaction ----
  let drag = null;
  const rel = (ev) => { const b = stage.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };
  const active = () => (mode === '2d' ? r2 : r3);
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
    tip.replaceChildren(...tipContent(hit)); tip.style.display = 'block';
    const b = stage.getBoundingClientRect();
    tip.style.left = Math.min(x + 14, b.width - tip.offsetWidth - 6) + 'px'; tip.style.top = Math.min(y + 14, b.height - tip.offsetHeight - 6) + 'px';
  });
  stage.addEventListener('pointerup', (ev) => {
    const d = drag; drag = null; if (!d || d.moved) return;
    const hit = active().pick(...rel(ev));
    tl.select(hit && hit.type === 'event' ? hit.i : -1);
  });
  stage.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  stage.addEventListener('dblclick', (ev) => { const [x, y] = rel(ev); animateTo(...zoomed(mode === '2d' ? r2.timeAt(x) : r3.timeAt(x, y), 0.25)); });
  const zoomed = (c, f) => { const w = (tl.view.t1 - tl.view.t0) * f; return [c - w / 2, c + w / 2]; };

  function tipContent(hit) {
    if (hit.type === 'event') {
      const i = tl.info(hit.i), res = i.interval[1] - i.interval[0] < US.s ? US.ms : US.s;
      return [h('b', {}, (i.id ? i.id + ' · ' : '') + i.label), h('div', { class: 'd' }, `${i.entity.name} · ${i.source.name}`),
        h('div', {}, i.interval[1] - i.interval[0] > 2 * US.s ? `${fmtTime(i.interval[0], res)} to ${fmtTime(i.interval[1], res)} (${fmtDuration(i.interval[1] - i.interval[0])})` : fmtTime((i.interval[0] + i.interval[1]) / 2, res)),
        i.observed ? null : h('div', { class: 'd' }, 'inferred, not observed'), i.conflict ? h('div', { style: `color:${th.conflict}` }, 'contradicts an ordering constraint') : null];
    }
    if (hit.type === 'gap') return [h('b', { style: `color:${gapColor(th, hit.gap)}` }, gapLabel(hit.gap) + (hit.gap.sourceName ? ' · ' + hit.gap.sourceName : '')), h('div', {}, hit.gap.reason),
      h('div', { class: 'd' }, `${fmtTime(hit.gap.t0)} to ${fmtTime(hit.gap.t1)} (${fmtDuration(hit.gap.t1 - hit.gap.t0)})`)];
    return [h('b', {}, `${hit.count} events`), h('div', { class: 'd' }, `${hit.lane.label} · ${fmtTime(hit.t0)} + ${fmtDuration(hit.t1 - hit.t0)}`),
      h('div', {}, `highest severity ${hit.peak}` + (hit.inferred ? ` · ${hit.inferred} inferred` : '')), h('div', { class: 'd' }, 'zoom in to see individual events')];
  }

  function animateTo(a, b, ms = 650) {
    cancelAnimationFrame(anim);
    const a0 = tl.view.t0, b0 = tl.view.t1, start = performance.now();
    // interpolate span geometrically so long zooms feel even
    const tick = (now) => {
      const u = Math.min(1, (now - start) / ms), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const span = Math.exp(Math.log(b0 - a0) + (Math.log(b - a) - Math.log(b0 - a0)) * e), c = (a0 + b0) / 2 + ((a + b) / 2 - (a0 + b0) / 2) * e;
      tl.setView(c - span / 2, c + span / 2);
      if (u < 1) anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  }

  function go(k) {
    const st = tl.goStep(k); if (!st) return;
    hypSel.value = tl.view.hypothesis || ''; pivotSel.value = tl.view.pivot;
    if (st.view && st.view !== mode && !opts.lockMode) setMode(st.view);
    if (st.window) { const p = (st.window[1] - st.window[0]) * 0.06; animateTo(st.window[0] - p, st.window[1] + p); }
  }

  // ---- side panel ----
  const lint = lintNarrative(tl);
  function renderSide() {
    const steps = s.narrative.steps, k = tl.view.step, st = steps[k];
    const nav = h('div', { class: 'tp-nav' },
      h('button', { onclick: () => go(Math.max(0, k - 1)) }, '‹ Back'), h('button', { onclick: () => go(k + 1) }, k < 0 ? 'Start walkthrough ›' : 'Next ›'),
      h('span', {}, k < 0 ? `${steps.length} steps` : `${k + 1} / ${steps.length}`), k >= 0 ? h('button', { onclick: () => tl.leaveStep(), title: 'Keep the view, drop the step focus' }, 'Explore freely') : null);
    const narr = h('div', { class: 'tp-sec' }, h('h3', {}, 'Narrative'),
      st ? [h('div', { class: 'tp-step-title' }, st.title), h('div', { class: 'tp-step-text' }, st.text),
        st.asOf != null ? h('div', { style: 'margin-top:6px;color:#e0b34a' }, `Showing only evidence known by ${fmtTime(st.asOf, US.min)} UTC`) : null]
        : h('div', { class: 'tp-step-text' }, s.meta.blurb || ''), nav,
      st ? h('div', { style: 'margin-top:8px' }, (st.cites || []).map((id) => { const i = s.eventIds.get(id); return h('div', { class: 'tp-cite', onclick: () => tl.select(i) }, h('i', {}, id), h('span', {}, s.rows[i].label)); })) : null);

    let detail = null;
    if (tl.view.selected >= 0) {
      const i = tl.info(tl.view.selected), res = US.ms, kv = [];
      const add = (k2, v) => { if (v != null && v !== '') kv.push(h('dt', {}, k2), h('dd', {}, v)); };
      add('Entity', `${i.entity.name} (${i.entity.type})`); add('Kind', i.kind); add('Source', i.source.name);
      add('Recorded', i.unanchored ? 'no timestamp: bounded by ordering only' : fmtTime(i.raw[0], res) + (i.raw[1] !== i.raw[0] ? ' to ' + fmtTime(i.raw[1], res) : ''));
      if (i.clockOffsetUs) add('Clock fix', `${i.clockOffsetUs > 0 ? '−' : '+'}${fmtDuration(Math.abs(i.clockOffsetUs))}. ${i.source.clock.note || ''}`);
      add('Interval', `${fmtTime(i.interval[0], res)} to ${fmtTime(i.interval[1], res)}`);
      add('Width', fmtDuration(i.interval[1] - i.interval[0]) + (i.tightenedBy > 1 ? `, tightened ${fmtDuration(i.tightenedBy)} by constraints` : ''));
      if (i.observed) { add('Artifact', i.row.artifact); add('SHA-256', i.row.sha256 ? i.row.sha256.slice(0, 24) + '… (synthetic)' : null); } else { add('Basis', i.row.basis); add('Confidence', String(i.row.confidence)); }
      if (Number.isFinite(i.learnedAt)) add('Known since', fmtTime(i.learnedAt, US.min));
      add('Note', i.row.note);
      const link = (e, other, arrow) => h('div', { class: 'tp-cite', onclick: () => { tl.select(other); } }, h('i', {}, arrow), h('span', {}, `${s.rows[other].id || ''} ${e.type}${e.violated ? ' (CONTRADICTED)' : ''}: ${e.note || s.rows[other].label}`));
      detail = h('div', { class: 'tp-sec' }, h('h3', {}, 'Selected event'),
        h('div', { style: 'font-weight:600;color:#fff;margin-bottom:5px' }, (i.id ? i.id + ' · ' : '') + i.label),
        h('div', { style: 'margin-bottom:6px' },
          h('span', { class: 'tp-tag', style: `color:${th.sev[s.sev[i.index]]}` }, 'severity ' + s.sev[i.index]),
          h('span', { class: 'tp-tag', style: 'color:#9aa6b8' }, i.observed ? 'observed' : 'inferred'),
          i.conflict ? h('span', { class: 'tp-tag', style: `color:${th.conflict}` }, 'contradiction') : null),
        h('dl', { class: 'tp-kv' }, kv),
        i.causes.length || i.effects.length ? h('div', { style: 'margin-top:6px' }, i.causes.map((e) => link(e, e.a, '←')), i.effects.map((e) => link(e, e.b, '→'))) : null,
        i.stances.map((x) => h('div', { style: `margin-top:4px;color:${x.claim.stance === 'contradict' ? th.contradict : th.support}` }, `${x.claim.stance === 'contradict' ? 'Contradicts' : 'Supports'} ${x.id}${x.claim.note ? ': ' + x.claim.note : ''}`)),
        h('div', { class: 'tp-nav' }, h('button', { onclick: () => animateTo(...around(i)) }, 'Zoom to event')));
    }

    const maxW = Math.max(1, ...tl.hyp.map((x) => x.support + x.contradict));
    const hyps = tl.hyp.length ? h('div', { class: 'tp-sec' }, h('h3', {}, 'Competing hypotheses'), tl.hyp.map((x) =>
      h('div', { class: 'tp-hyp' + (tl.view.hypothesis === x.id ? ' on' : ''), onclick: () => { tl.setHypothesis(tl.view.hypothesis === x.id ? null : x.id); hypSel.value = tl.view.hypothesis || ''; } },
        h('div', { style: 'font-weight:600' }, `${x.id} · ${x.name}`),
        h('div', { class: 'tp-hbar' }, h('div', { style: `width:${x.support / maxW * 100}%;background:${th.support}` }), h('div', { style: `width:${x.contradict / maxW * 100}%;background:${th.contradict}` })),
        h('div', { style: 'color:#9aa6b8' }, `support ${x.support.toFixed(1)} · contradict ${x.contradict.toFixed(1)} · ${x.unexplained.length} key events not addressed`)))) : null;

    // Evidence gaps, widest first within each class; click to go there.
    const rank = (g) => (g.kind === 'detected' ? 0 : g.cause === 'tamper' ? 1 : 2);
    const uniq = new Map(); for (const g of tl.gaps) { const key = `${g.kind}|${g.source || tl.pivot.lanes[g.lane].key}|${g.t0}|${g.t1}`; if (!uniq.has(key)) uniq.set(key, { ...g, lanes: 1 }); else uniq.get(key).lanes++; }
    const gl = [...uniq.values()].sort((a, b) => rank(a) - rank(b) || a.t0 - b.t0);
    const gapSec = gl.length ? h('div', { class: 'tp-sec' }, h('h3', {}, `Evidence gaps (${gl.length})`), gl.map((g) => {
      const pad = (g.t1 - g.t0) * 0.6;
      return h('div', { class: 'tp-cite', title: g.reason, onclick: () => animateTo(Math.max(g.t0 - pad, s.range[0]), Math.min(g.t1 + pad, s.range[1])) },
        h('i', { class: 'tp-sw', style: `background:${gapColor(th, g)};min-width:10px;margin-top:4px` }),
        h('span', {}, h('b', { style: `color:${gapColor(th, g)};font-weight:600` }, gapLabel(g).toLowerCase()), ` · ${g.sourceName || tl.pivot.lanes[g.lane].label} · ${fmtDuration(g.t1 - g.t0)}`, h('div', { style: 'color:#7c8798' }, fmtTime(g.t0, US.min) + (g.lanes > 1 ? ` · ${g.lanes} lanes` : ''))));
    })) : null;

    const issues = lint.filter((l) => l.level !== 'info'), unc = lint.filter((l) => l.level === 'info');
    const lintSec = h('div', { class: 'tp-sec' }, h('h3', {}, 'Narrative check'),
      issues.length ? issues.map((l) => h('div', { class: 'tp-lint ' + l.level }, l.message)) : h('div', { class: 'tp-lint' }, 'Every step cites evidence that exists, was known at the time, and lies in its window.'),
      unc.length ? h('details', {}, h('summary', { style: 'cursor:pointer;color:#9aa6b8' }, `${unc.length} key events never mentioned`), unc.map((l) => h('div', { class: 'tp-lint' }, l.message.replace('key event ', '').replace(' is never mentioned in the narrative', '')))) : null);

    const sw = (c, t, extra = '') => h('span', {}, h('i', { class: 'tp-sw', style: `background:${c};${extra}` }), t);
    const legend = h('div', { class: 'tp-sec' }, h('h3', {}, 'Legend'), h('div', { class: 'tp-legend' },
      th.sev.map((c, i) => sw(c, 'sev ' + i)), sw('transparent', 'inferred', 'border:1.6px solid #9aa6b8;border-radius:50%'), sw('#9aa6b855', 'time uncertainty', 'width:22px;height:6px;border:1px solid #9aa6b8'),
      sw(th.gapDeclared, 'evidence destroyed'), sw(th.gapBenign, 'not collected / lost'), sw(th.gapDetected, 'unexplained silence'), sw(th.support, 'supports'), sw(th.contradict, 'contradicts'), sw(th.conflict, 'contradiction')));
    side.replaceChildren(...[narr, detail, gapSec, hyps, lintSec, legend].filter(Boolean));
  }
  const around = (i) => { const w = Math.max((i.interval[1] - i.interval[0]) * 3, 2 * US.min), c = (i.interval[0] + i.interval[1]) / 2; return [c - w / 2, c + w / 2]; };

  const off = tl.on((what) => { if (what !== 'view') renderSide(); if (what === 'engine') engSel.value = tl.engine.name; });
  const onKey = (ev) => { if (ev.target.tagName === 'INPUT' || ev.target.tagName === 'SELECT') return; if (ev.key === 'ArrowRight') go(tl.view.step + 1); else if (ev.key === 'ArrowLeft') go(Math.max(0, tl.view.step - 1)); };
  window.addEventListener('keydown', onKey);
  setMode(opts.mode || '2d'); renderSide();

  return {
    setMode, go, animateTo, renderer2d: r2, get renderer3d() { return r3; },
    destroy() { cancelAnimationFrame(anim); off(); window.removeEventListener('keydown', onKey); r2.destroy(); if (r3) r3.destroy(); el.replaceChildren(); },
  };
}
