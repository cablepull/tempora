// WASM engine: same contract as JsEngine, kernels in Rust (wasm/src/lib.rs).
// Columns are copied into linear memory once per load(); per-frame calls pass pointers only.

const TYPES = { f64: [Float64Array, 8], u32: [Uint32Array, 4], u8: [Uint8Array, 1] };

export class WasmEngine {
  /** @param {BufferSource|Response|Promise<Response>|WebAssembly.Module} src */
  static async create(src) {
    let instance;
    if (src instanceof WebAssembly.Module) instance = await WebAssembly.instantiate(src, {});
    else if (src instanceof ArrayBuffer || ArrayBuffer.isView(src)) ({ instance } = await WebAssembly.instantiate(src, {}));
    else ({ instance } = await WebAssembly.instantiateStreaming(src, {}));
    return new WasmEngine(instance);
  }

  constructor(instance) {
    this.name = 'wasm'; this.x = instance.exports; this.owned = new Map(); this.scratch = new Map();
    this.pMask = 0; this.nLanes = 0;
  }

  view(type, ptr, len) { const [T] = TYPES[type]; return new T(this.x.memory.buffer, ptr, len); }
  #alloc(type, len) { const bytes = Math.max(8, len * TYPES[type][1]); return { ptr: this.x.tp_alloc(bytes), bytes, type, len }; }
  #free(b) { if (b) this.x.tp_free(b.ptr, b.bytes); }
  /** Persistent named buffer holding a copy of `src`. */
  #put(name, type, src) {
    this.#free(this.owned.get(name));
    const b = this.#alloc(type, src.length);
    this.view(type, b.ptr, src.length).set(src);
    this.owned.set(name, b); return b.ptr;
  }
  /** Reusable scratch buffer, grown on demand, so per-frame calls do not allocate. */
  #tmp(name, type, len) {
    let b = this.scratch.get(name);
    if (!b || b.len < len || b.type !== type) { this.#free(b); b = this.#alloc(type, Math.max(len, 64)); this.scratch.set(name, b); if (name[0] === 'b') this.baseReady = false; }
    return b.ptr;
  }

  load(c) {
    this.c = c; const n = this.n = c.n;
    this.pMin = this.#put('tMin', 'f64', c.tMin); this.pMax = this.#put('tMax', 'f64', c.tMax);
    this.pFlags = this.#put('flags', 'u8', c.flags); this.pSev = this.#put('sev', 'u8', c.sev);
    this.pWide = this.#put('wide', 'u32', c.wide);
    const isWide = new Uint8Array(n); for (const i of c.wide) isWide[i] = 1;
    this.pIsWide = this.#put('isWide', 'u8', isWide);
    this.pOrder = this.#put('order', 'u32', new Uint32Array(n));
    this.pSMin = this.#put('sMin', 'f64', new Float64Array(n));
    this.pSMid = this.#put('sMid', 'f64', new Float64Array(n)); this.pSFS = this.#put('sFS', 'u8', new Uint8Array(n));
    this.pSLane = this.#put('sLane', 'u32', new Uint32Array(n));
    this.x.tp_sort(n, this.pMin, this.pOrder, this.pSMin);
    this.x.tp_gather_static(n, this.pOrder, this.pMin, this.pMax, this.pFlags, this.pSev, this.pSMid, this.pSFS);
    this.order = this.view('u32', this.pOrder, n).slice();
    this.baseReady = false; if (this.pLane) this.#gather();
  }
  setLanes(lane, nLanes) { this.pLane = this.#put('lane', 'u32', lane); this.nLanes = nLanes; this.#gather(); }
  setMask(mask) { this.pMask = mask ? this.#put('mask', 'u8', mask) : 0; if (this.pLane) this.#gather(); }
  #gather() {
    this.x.tp_gather_lanes(this.n, this.pOrder, this.pLane, this.pMask, this.pIsWide, this.nLanes, this.pSLane);
    this.pLaneStart = this.#put('laneStart', 'u32', new Uint32Array(this.nLanes + 2)); this.pLaneRows = this.#put('laneRows', 'u32', new Uint32Array(this.n));
    this.x.tp_lane_index(this.n, this.pSLane, this.nLanes, this.pLaneStart, this.pLaneRows);
    this.baseReady = false;
  }

  aggregate(t0, t1, bins) {
    const cells = this.nLanes * bins, c = this.c, B = c.baseBins;
    const pT = this.#tmp('total', 'u32', cells), pI = this.#tmp('inferred', 'u32', cells), pP = this.#tmp('peak', 'u8', cells);
    if ((t1 - t0) / bins >= 4 * c.baseW && this.nLanes * B <= 4194304) {
      const bT = this.#tmp('bTotal', 'u32', this.nLanes * B), bI = this.#tmp('bInferred', 'u32', this.nLanes * B), bP = this.#tmp('bPeak', 'u8', this.nLanes * B);
      if (!this.baseReady) { this.x.tp_base_build(this.n, this.pMin, this.pMax, this.pLane, this.pFlags, this.pSev, this.pMask, this.nLanes, c.baseLo, c.baseW, B, bT, bI, bP); this.baseReady = true; }
      this.x.tp_base_resample(this.nLanes, c.baseLo, c.baseW, B, bT, bI, bP, t0, t1, bins, pT, pI, pP);
    } else {
      this.x.tp_aggregate(this.n, this.pSMin, this.pSMid, this.pSLane, this.pSFS, this.pMin, this.pMax, this.pLane, this.pFlags, this.pSev,
        this.pMask, this.pWide, c.wide.length, c.maxDur, t0, t1, bins, this.nLanes, pT, pI, pP);
    }
    return { total: this.view('u32', pT, cells).slice(), inferred: this.view('u32', pI, cells).slice(), peak: this.view('u8', pP, cells).slice() };
  }

  query(t0, t1, laneDetail, cap) {
    const c = this.c;
    const pD = this.#tmp('detail', 'u8', this.nLanes), pO = this.#tmp('qout', 'u32', cap);
    this.view('u8', pD, this.nLanes).set(laneDetail);
    const count = this.x.tp_query(this.n, this.pOrder, this.pSMin, this.pMin, this.pMax, this.pLane, this.pMask,
      this.pLaneStart, this.pLaneRows, this.pWide, c.wide.length, c.maxDur, t0, t1, pD, this.nLanes, pO, cap);
    return { idx: this.view('u32', pO, Math.min(count, cap)).slice(), count };
  }

  pack(idx, pad, maxRows) {
    const m = idx.length;
    const pI = this.#tmp('pidx', 'u32', m), pR = this.#tmp('prow', 'u8', m);
    this.view('u32', pI, m).set(idx);
    this.x.tp_pack(m, pI, this.n, this.pMin, this.pMax, this.pLane, this.nLanes, pad, maxRows, pR);
    return this.view('u8', pR, m).slice();
  }

  solve(c, tMin, tMax, maxPasses = 256) {
    const m = c.a.length, n = tMin.length;
    const b = [this.#alloc('u32', m), this.#alloc('u32', m), this.#alloc('f64', m), this.#alloc('f64', m), this.#alloc('f64', n), this.#alloc('f64', n)];
    [c.a, c.b, c.minGap, c.maxGap, tMin, tMax].forEach((src, i) => this.view(b[i].type, b[i].ptr, src.length).set(src));
    const r = this.x.tp_solve(m, b[0].ptr, b[1].ptr, b[2].ptr, b[3].ptr, n, b[4].ptr, b[5].ptr, maxPasses);
    tMin.set(this.view('f64', b[4].ptr, n)); tMax.set(this.view('f64', b[5].ptr, n));
    b.forEach((x) => this.#free(x));
    return { passes: Math.abs(r), converged: r > 0 || m === 0 };
  }

  dispose() { for (const b of this.owned.values()) this.#free(b); for (const b of this.scratch.values()) this.#free(b); this.owned.clear(); this.scratch.clear(); }
}
