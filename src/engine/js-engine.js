// Pure JavaScript engine. This is the reference implementation: the WASM engine must
// produce bit-identical output for every kernel (see test/parity.test.js).
//
// Engine contract (both engines):
//   load(cols)                       cols: {n,tMin,tMax,flags,sev,maxDur,wide,baseLo,baseW,baseBins}; builds the time index
//   setLanes(lane, nLanes)           per-event lane assignment (NO_LANE hides an event)
//   setMask(mask|null)               Uint8Array, 0 hides an event
//   aggregate(t0,t1,bins)            -> {total,inferred,peak} per lane x bin, by interval midpoint.
//                                    Zoomed-in windows scan time-ordered columns; once a display bin spans
//                                    4+ base bins the frame is resampled from a precomputed histogram
//                                    (cols.baseBins over the whole range), so cost no longer grows with n.
//   query(t0,t1,laneDetail,cap)      -> {idx,count} events overlapping the window in detail lanes (lane by lane)
//   pack(idx,pad,maxRows)            -> Uint8Array sub-row per event (greedy interval colouring per lane)
//   solve(c,tMin,tMax,maxPasses)     -> {passes,converged} tightens intervals in place

/** Stable LSD radix sort of float64 keys; returns the permutation. Ties keep index order. */
export function sortIndex(keys) {
  const n = keys.length;
  const u = new Uint32Array(keys.buffer, keys.byteOffset, n * 2);
  const hi = new Uint32Array(n), lo = new Uint32Array(n);
  for (let i = 0; i < n; i++) {             // map IEEE-754 doubles to unsigned order
    const h = u[2 * i + 1], l = u[2 * i];
    if (h & 0x80000000) { hi[i] = ~h >>> 0; lo[i] = ~l >>> 0; } else { hi[i] = (h | 0x80000000) >>> 0; lo[i] = l; }
  }
  let a = new Uint32Array(n), b = new Uint32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  const cnt = new Uint32Array(65536);
  for (let pass = 0; pass < 4; pass++) {
    const w = pass < 2 ? lo : hi, sh = (pass & 1) * 16;
    cnt.fill(0);
    for (let i = 0; i < n; i++) cnt[(w[i] >>> sh) & 0xffff]++;
    let sum = 0, skip = false;
    for (let d = 0; d < 65536; d++) { const c = cnt[d]; if (c === n) skip = true; cnt[d] = sum; sum += c; }
    if (skip) continue;                     // all keys share this digit
    for (let i = 0; i < n; i++) { const e = a[i]; b[cnt[(w[e] >>> sh) & 0xffff]++] = e; }
    const t = a; a = b; b = t;
  }
  return a;
}

function lowerBound(arr, n, x) {
  let lo = 0, hi = n;
  while (lo < hi) { const m = (lo + hi) >>> 1; if (arr[m] < x) lo = m + 1; else hi = m; }
  return lo;
}

const NO = 0xffffffff;

export class JsEngine {
  constructor() { this.name = 'js'; this.mask = null; this.nLanes = 0; }
  static async create() { return new JsEngine(); }

  load(c) {
    this.c = c; const n = this.n = c.n;
    this.order = sortIndex(c.tMin);
    // Columns re-ordered by time, so a window scan reads memory sequentially.
    this.sMin = new Float64Array(n); this.sMid = new Float64Array(n); this.sFS = new Uint8Array(n); this.sLane = new Uint32Array(n);
    this.isWide = new Uint8Array(n);
    for (const i of c.wide) this.isWide[i] = 1;
    for (let k = 0; k < n; k++) { const i = this.order[k]; this.sMin[k] = c.tMin[i]; this.sMid[k] = (c.tMin[i] + c.tMax[i]) * 0.5; this.sFS[k] = (c.flags[i] & 1) | (c.sev[i] << 1); }
    this.base = null; if (this.lane) this.#gather();
  }
  setLanes(lane, nLanes) { this.lane = lane; this.nLanes = nLanes; this.#gather(); }
  setMask(mask) { this.mask = mask; if (this.lane) this.#gather(); }

  /** Effective lane per sorted row: hidden, masked and wide rows are folded into one sentinel. */
  #gather() {
    const { order, sLane, lane, mask, isWide, nLanes, n } = this;
    const start = this.laneStart = new Uint32Array(nLanes + 2);
    for (let k = 0; k < n; k++) { const i = order[k], L = lane[i]; const e = sLane[k] = L >= nLanes || isWide[i] || (mask && !mask[i]) ? NO : L; if (e !== NO) start[e + 2]++; }
    for (let L = 0; L < nLanes; L++) start[L + 2] += start[L + 1];          // counting sort: rows of each lane, in time order
    const rows = this.laneRows = new Uint32Array(n);
    for (let k = 0; k < n; k++) { const e = sLane[k]; if (e !== NO) rows[start[e + 1]++] = k; }
    this.base = null;
  }

  /** Fixed-resolution histogram over the whole range; zoomed-out frames resample it in O(bins). */
  #buildBase() {
    const { tMin, tMax, flags, sev, baseLo, baseW, baseBins: B } = this.c, { lane, mask, nLanes, n } = this;
    const total = new Uint32Array(nLanes * B), inferred = new Uint32Array(nLanes * B), peak = new Uint8Array(nLanes * B);
    for (let i = 0; i < n; i++) {
      const L = lane[i]; if (L >= nLanes || (mask && !mask[i])) continue;
      let j = Math.floor(((tMin[i] + tMax[i]) * 0.5 - baseLo) / baseW); if (j >= B) j = B - 1; if (j < 0) j = 0;
      const o = L * B + j; total[o]++; if (flags[i] & 1) inferred[o]++; if (sev[i] > peak[o]) peak[o] = sev[i];
    }
    this.base = { total, inferred, peak };
  }

  aggregate(t0, t1, bins) {
    const c = this.c, { nLanes, n } = this;
    const total = new Uint32Array(nLanes * bins), inferred = new Uint32Array(nLanes * bins), peak = new Uint8Array(nLanes * bins);
    const scale = bins / (t1 - t0), B = c.baseBins;
    if ((t1 - t0) / bins >= 4 * c.baseW && nLanes * B <= 4194304) {
      if (!this.base) this.#buildBase();
      const bt = this.base.total, bi = this.base.inferred, bp = this.base.peak;
      const j0 = Math.max(0, Math.floor((t0 - c.baseLo) / c.baseW)), j1 = Math.min(B - 1, Math.ceil((t1 - c.baseLo) / c.baseW));
      for (let j = j0; j <= j1; j++) {
        const ctr = c.baseLo + (j + 0.5) * c.baseW; if (ctr < t0 || ctr >= t1) continue;
        let b = Math.floor((ctr - t0) * scale); if (b >= bins) b = bins - 1;
        for (let L = 0; L < nLanes; L++) {
          const v = bt[L * B + j]; if (!v) continue;
          const o = L * bins + b; total[o] += v; inferred[o] += bi[L * B + j]; if (bp[L * B + j] > peak[o]) peak[o] = bp[L * B + j];
        }
      }
      return { total, inferred, peak };
    }
    const { sMin, sMid, sLane, sFS } = this;
    for (let k = lowerBound(sMin, n, t0 - c.maxDur); k < n && sMin[k] < t1; k++) {
      const L = sLane[k]; if (L === NO) continue;
      const mid = sMid[k]; if (mid < t0 || mid >= t1) continue;
      let b = Math.floor((mid - t0) * scale); if (b >= bins) b = bins - 1;
      const o = L * bins + b, fs = sFS[k];
      total[o]++; if (fs & 1) inferred[o]++; if (fs >> 1 > peak[o]) peak[o] = fs >> 1;
    }
    const { tMin, tMax, flags, sev, wide } = c, { lane, mask } = this;
    for (let w = 0; w < wide.length; w++) {
      const i = wide[w], L = lane[i]; if (L >= nLanes || (mask && !mask[i])) continue;
      const mid = (tMin[i] + tMax[i]) * 0.5; if (mid < t0 || mid >= t1) continue;
      let b = Math.floor((mid - t0) * scale); if (b >= bins) b = bins - 1;
      const o = L * bins + b; total[o]++; if (flags[i] & 1) inferred[o]++; if (sev[i] > peak[o]) peak[o] = sev[i];
    }
    return { total, inferred, peak };
  }

  /** Detail lanes are read through a per-lane index, so cost follows what is drawn, not n. */
  query(t0, t1, laneDetail, cap) {
    const { tMin, tMax, maxDur, wide } = this.c;
    const { order, sMin, lane, nLanes, mask, laneStart, laneRows } = this;
    const idx = new Uint32Array(cap); let count = 0;
    const from = t0 - maxDur;
    for (let L = 0; L < nLanes; L++) {
      if (!laneDetail[L]) continue;
      let lo = laneStart[L], hi = laneStart[L + 1]; const end = hi;
      while (lo < hi) { const m = (lo + hi) >>> 1; if (sMin[laneRows[m]] < from) lo = m + 1; else hi = m; }
      for (let x = lo; x < end; x++) {
        const k = laneRows[x]; if (sMin[k] > t1) break;
        const i = order[k]; if (tMax[i] < t0) continue;
        if (count < cap) idx[count] = i; count++;
      }
    }
    for (let w = 0; w < wide.length; w++) {
      const i = wide[w], L = lane[i];
      if (L >= nLanes || !laneDetail[L] || (mask && !mask[i]) || tMax[i] < t0 || tMin[i] > t1) continue;
      if (count < cap) idx[count] = i; count++;
    }
    return { idx: idx.subarray(0, Math.min(count, cap)), count };
  }

  pack(idx, pad, maxRows) {
    const { tMin, tMax } = this.c; const { lane, nLanes } = this;
    const ends = new Float64Array(nLanes * maxRows).fill(-Infinity);
    const rows = new Uint8Array(idx.length);
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k], base = lane[i] * maxRows, a = tMin[i];
      let best = 0, bestEnd = Infinity, r = 0;
      for (; r < maxRows; r++) {
        const e = ends[base + r];
        if (e + pad <= a) break;
        if (e < bestEnd) { bestEnd = e; best = r; }
      }
      if (r === maxRows) r = best;          // overflow: reuse the row that frees up first
      rows[k] = r;
      if (tMax[i] > ends[base + r]) ends[base + r] = tMax[i];
    }
    return rows;
  }

  solve(c, tMin, tMax, maxPasses = 256) {
    const m = c.a.length; let passes = 0, changed = true;
    while (changed && passes < maxPasses) {
      changed = false; passes++;
      for (let e = 0; e < m; e++) {
        const a = c.a[e], b = c.b[e], g = c.minGap[e], G = c.maxGap[e];
        let v = tMin[a] + g; if (tMin[b] < v) { tMin[b] = v; changed = true; }
        v = tMax[b] - g; if (tMax[a] > v) { tMax[a] = v; changed = true; }
        if (G !== Infinity) {
          v = tMax[a] + G; if (tMax[b] > v) { tMax[b] = v; changed = true; }
          v = tMin[b] - G; if (tMin[a] < v) { tMin[a] = v; changed = true; }
        }
      }
    }
    return { passes, converged: !changed };
  }

  dispose() {}
}
