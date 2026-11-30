// Absence of evidence is drawn, not implied. Two kinds of gap:
//   declared  the dataset states a source was not collecting (cleared log, sensor offline)
//   detected  a lane goes silent when its own daily and weekly rhythm says it should have been busy
import { US } from '../core/time.js';

/**
 * @returns {{lane:number,t0:number,t1:number,kind:'declared'|'detected',reason:string}[]}
 */
export function detectGaps(tl, { minExpected = 25, minEvents = 300, minUs = 20 * US.min } = {}) {
  const s = tl.store, { lane, lanes, by } = tl.pivot, order = tl.engine.order;
  const out = [];

  if (by === 'entity' || by === 'source') {
    const laneOfKey = new Map(lanes.map((l, i) => [l.key, i]));
    let srcLanes = null;
    for (const g of s.declaredGaps) {
      let targets;
      if (by === 'source') targets = [laneOfKey.get(g.source)];
      else if (g.entity) targets = [laneOfKey.get(g.entity)];
      else {
        if (!srcLanes) { srcLanes = new Map(); for (let i = 0; i < s.n; i++) { const k = s.source[i]; if (!srcLanes.has(k)) srcLanes.set(k, new Set()); srcLanes.get(k).add(lane[i]); } }
        targets = [...(srcLanes.get(s.sources.idx(g.source)) || [])];
      }
      for (const L of targets) if (L !== undefined) out.push({ lane: L, t0: g.t0, t1: g.t1, kind: 'declared', cause: g.cause || 'unknown', reason: g.reason || 'source not collecting', source: g.source, sourceName: (s.sources.get(g.source) || {}).name || g.source });
    }
  }

  // Detected gaps. A fixed threshold fails on anything with a daily or weekly rhythm (a quiet night
  // is not a gap), so each lane gets its own rate profile by hour. A silence is flagged when
  // that profile says `minExpected` or more events should have arrived and none did. For a Poisson
  // process the chance of that is e^-minExpected, about 1e-11 at the default of 25.
  const HOUR = US.h, first = new Float64Array(lanes.length).fill(NaN), last = new Float64Array(lanes.length).fill(NaN);
  const count = lanes.map(() => new Float64Array(168)), cand = lanes.map(() => []), total = new Uint32Array(lanes.length);
  // With four weeks or more of data the profile is per hour of the week; with less, a single
  // Friday is not a baseline, so hours are pooled into weekday and weekend.
  const weekly = s.range[1] - s.range[0] >= 28 * US.d;
  const how = (t) => {
    const h = Math.floor(t / HOUR), hw = (((h + 96) % 168) + 168) % 168;                               // 1970-01-01 was a Thursday; 0 = Sunday 00:00
    return weekly ? hw : (hw < 24 || hw >= 144 ? 24 : 0) + (hw % 24);
  };
  for (let k = 0; k < s.n; k++) {
    const i = order[k], L = lane[i];
    if (s.flags[i] & 2) continue;
    const t = s.tMin[i];                       // order is by tMin, so this never runs backwards
    // Measure a silence from the END of the last interval: a source with hour granularity is not
    // silent for 59 minutes of every hour.
    if (Number.isNaN(first[L])) first[L] = t; else if (t - last[L] > minUs) cand[L].push(last[L], t);
    if (!(s.tMax[i] <= last[L])) last[L] = s.tMax[i];
    count[L][how(t)]++; total[L]++;
  }
  // time spent in each hour-of-week bin across [a, b)
  const exposure = (a, b, out) => { for (let t = a; t < b;) { const next = Math.min(b, (Math.floor(t / HOUR) + 1) * HOUR); out[how(t)] += (next - t) / HOUR; t = next; } return out; };
  for (let L = 0; L < lanes.length; L++) {
    if (total[L] < minEvents || !cand[L].length) continue;
    const exp = exposure(first[L], last[L], new Float64Array(168)), rate = new Float64Array(168);
    for (let h = 0; h < 168; h++) rate[h] = exp[h] > 0.05 ? count[L][h] / exp[h] : 0;
    for (let j = 0; j < cand[L].length; j += 2) {
      const t0 = cand[L][j], t1 = cand[L][j + 1], e = exposure(t0, t1, new Float64Array(168));
      let expected = 0; for (let h = 0; h < 168; h++) expected += e[h] * rate[h];
      if (expected < minExpected) continue;
      if (out.some((g) => g.lane === L && g.kind === 'declared' && g.t0 < t1 && g.t1 > t0)) continue;
      out.push({ lane: L, t0, t1, kind: 'detected', expected, reason: `About ${Math.round(expected)} events were expected here from this lane's usual rhythm; none were recorded. Nobody declared this gap.` });
    }
  }
  return out;
}
