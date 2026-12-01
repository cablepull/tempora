// Scene builder: turns (timeline, viewport width) into a renderer-agnostic description.
// Both the Canvas 2D and the WebGL 3D renderer draw from this, so they can never disagree
// about what is on screen. Level of detail is decided per lane: a quiet lane shows individual
// events while a busy lane next to it shows density bins.
import { FLAG } from '../core/store.js';
import { tier, corroboration, originOf, linchpins } from '../analysis/standing.js';

export const DEFAULTS = { binPx: 5, detailLimit: 90, maxRows: 3, markPx: 9, maxEdges: 1500 };

export function buildScene(tl, width, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const s = tl.store, eng = tl.engine, { t0, t1 } = tl.view;
  // When the view hides, lanes with nothing left are folded: they sort last and are not drawn.
  const allL = tl.pivot.lanes.length, nL = tl.pivot.shown ?? allL, lanes = nL === allL ? tl.pivot.lanes : tl.pivot.lanes.slice(0, nL), lane = tl.pivot.lane;
  const bins = Math.max(1, Math.floor(width / o.binPx));
  const agg = eng.aggregate(t0, t1, bins);

  const laneTotal = new Uint32Array(allL), laneDetail = new Uint8Array(allL);
  let maxBin = 1;
  for (let L = 0; L < allL; L++) {
    let sum = 0;
    for (let b = 0, p = L * bins; b < bins; b++, p++) { const v = agg.total[p]; sum += v; if (v > maxBin) maxBin = v; }
    laneTotal[L] = sum; laneDetail[L] = sum <= o.detailLimit ? 1 : 0;
  }

  const cap = allL * o.detailLimit * 2 + 2048;
  const q = eng.query(t0, t1, laneDetail, cap);
  const idx = Array.from(q.idx).sort((a, b) => s.tMin[a] - s.tMin[b] || a - b);
  const marks = Uint32Array.from(idx);
  const rows = eng.pack(marks, ((t1 - t0) / width) * (o.markPx + 3), o.maxRows);

  // Key and conflicting events inside dense lanes are never swallowed by aggregation. The same
  // holds for anything the reader is being pointed at: the focus set, the step's citations, and
  // events claimed by the active hypothesis.
  const focus = tl.focus();
  const cited = new Set(tl.cited());
  const hyp = tl.lens();
  const must = new Set(tl.keyIdx);
  for (const i of cited) must.add(i);
  for (const i of focus.set) must.add(i);
  if (hyp) for (const i of hyp.byEvent.keys()) must.add(i);
  // Live additions: what is new in view is drawn individually (up to a limit), what is new off
  // screen is counted per side, and each lane knows how many new events it holds in view.
  const freshIdx = tl.freshIdx(), fresh = tl.freshSet(), ghosts = tl.ghostIdx(), freshLane = new Uint32Array(allL), freshOff = [0, 0];
  let shown = 0;
  for (const i of freshIdx) {
    if (tl.mask && !tl.mask[i]) continue;
    if (s.tMax[i] < t0) freshOff[0]++; else if (s.tMin[i] > t1) freshOff[1]++;
    else { freshLane[lane[i]]++; if (shown < 300 && (s.sev[i] > 0 || freshIdx.length <= 300)) { must.add(i); shown++; } }
  }
  for (const i of ghosts.keys()) must.add(i);
  const pins = [];
  const mask = tl.mask;
  for (const i of must) {
    if (s.tMax[i] < t0 || s.tMin[i] > t1 || laneDetail[lane[i]] || (mask && !mask[i])) continue;
    pins.push(i);
  }
  pins.sort((a, b) => s.tMin[a] - s.tMin[b] || a - b);

  const visible = new Set(marks); for (const i of pins) visible.add(i);
  const edges = [];
  for (const e of s.edges) {
    if (!visible.has(e.a) && !visible.has(e.b)) continue;
    if (mask && (!mask[e.a] || !mask[e.b])) continue;
    edges.push(e);
    if (edges.length >= o.maxEdges) break;
  }
  // Provenance links (support -> the event that rests on it), drawn in their own style.
  const hotProv = new Set(focus.prov.map(([a, b]) => a + ':' + b));
  const prov = [];
  for (const [a, b] of s.prov) {
    if (!visible.has(a) && !visible.has(b)) continue;
    if (mask && (!mask[a] || !mask[b])) continue;
    prov.push({ a, b, hot: hotProv.has(a + ':' + b) });
  }

  const gaps = tl.gaps.filter((g) => g.t1 > t0 && g.t0 < t1 && g.lane < nL);
  // Asset status per lane, when lanes are entities and the case assesses its assets.
  let laneStatus = null;
  if (tl.pivot.by === 'entity' && tl.scopes().lenses.size) { const as = tl.scopes().assess; laneStatus = lanes.map((ln) => { const a = as.get(s.entities.idx(ln.key)); return a ? a.status : null; }); }

  // Standing of what is drawn: the tier of the lens hypothesis's claim, independent sources
  // behind claimed events, supplied data, and linchpins.
  const stand = new Map(), lp = linchpins(tl).events;
  for (const i of visible) {
    const c = hyp && hyp.byEvent.get(i), o2 = originOf(s, i), pin = lp.has(i);
    if (!c && !o2.supplied && !pin) continue;
    stand.set(i, { tier: c ? tier(tl, c, i).tier : null, n: c || pin ? corroboration(tl, i).n : 1, supplied: o2.supplied, unverified: o2.unverified, linchpin: pin });
  }

  return { t0, t1, width, bins, binPx: width / bins, lanes, lane, agg, laneTotal, laneDetail, maxBin,
    marks, rows, pins, edges, prov, gaps, laneStatus, cited, focus, hyp, stand, folded: allL - nL, hidden: tl.hidden(), fresh, freshLane, freshOff, ghosts, truncated: q.count > cap,
    selected: tl.view.selected, store: s, FLAG, maxRows: o.maxRows, markPx: o.markPx };
}
