// Timeline: owns a Store, an engine and the view state. Renderers and UI only talk to this.
import { Store, FLAG } from './store.js';
import { JsEngine } from '../engine/js-engine.js';
import { WasmEngine } from '../engine/wasm-engine.js';
import { detectGaps } from '../analysis/coverage.js';
import { evaluateHypotheses } from '../analysis/hypotheses.js';

export class Timeline {
  /**
   * @param {object} dataset
   * @param {{engine?: 'auto'|'js'|'wasm', wasm?: any}} opts  `wasm` is bytes, a Response or a Module
   */
  static async create(dataset, opts = {}) {
    const tl = new Timeline(new Store(dataset));
    tl.wasmSource = opts.wasm || null;
    await tl.setEngine(opts.engine || 'auto');
    return tl;
  }

  constructor(store) {
    this.store = store; this.listeners = new Set(); this.engine = null; this.rev = 0;
    this.view = { t0: 0, t1: 1, pivot: store.meta.defaultPivot || 'entity', step: -1, hypothesis: null, selected: -1 };
    this.filter = { asOf: Infinity, minSev: 0, text: '', hideInferred: false };
    this.stats = { solve: null, conflicts: [] };
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(what = 'view') { this.rev++; for (const fn of this.listeners) fn(what, this); }

  async setEngine(kind) {
    let engine = null;
    if (kind !== 'js' && this.wasmSource) {
      try {
        if (!this.wasmModule) {
          const src = await this.wasmSource;
          this.wasmModule = src instanceof WebAssembly.Module ? src
            : await WebAssembly.compile(src instanceof Response ? await src.arrayBuffer() : src);
        }
        engine = await WasmEngine.create(this.wasmModule);
      } catch (err) { if (kind === 'wasm') throw err; }
    } else if (kind === 'wasm') throw new Error('tempora: no wasm source provided');
    if (!engine) engine = await JsEngine.create();
    if (this.engine) this.engine.dispose();
    this.engine = engine;
    const first = this.view.t1 === 1 && this.view.t0 === 0;
    this.rebuild();
    if (first) this.fit();
    this.emit('engine');
  }

  /** Recompute everything derived from clocks and constraints, then reload the engine. */
  rebuild() {
    const s = this.store;
    s.rebuildTimes();
    // A constraint that the corrected clocks contradict outright is evidence in itself (a forged
    // timestamp, a wrong clock offset, or a wrong claim). Quarantine it: flag both ends and keep it
    // out of propagation, otherwise one forged timestamp would drag every upstream event with it.
    const conflicts = [];
    for (const e of s.edges) {
      e.violated = e.type !== 'correlated' && s.baseMin[e.a] + (e.minGapUs || 0) > s.baseMax[e.b]
        || (e.maxGapUs != null && s.baseMin[e.b] - e.maxGapUs > s.baseMax[e.a]);
      if (e.violated) for (const i of [e.a, e.b]) if (!(s.flags[i] & FLAG.CONFLICT)) { s.flags[i] |= FLAG.CONFLICT; conflicts.push(i); }
    }
    const c = s.constraintArrays();
    const r = this.engine.solve(c, s.tMin, s.tMax);
    for (let i = 0; i < s.n; i++) {
      if (s.tMin[i] > s.tMax[i]) {      // infeasible through a chain rather than one edge
        if (!(s.flags[i] & FLAG.CONFLICT)) conflicts.push(i);
        s.flags[i] |= FLAG.CONFLICT;
        const a = s.tMax[i]; s.tMax[i] = s.tMin[i]; s.tMin[i] = a;
      }
    }
    this.stats.solve = { ...r, constraints: c.a.length }; this.stats.conflicts = conflicts;
    const { maxDur, wide } = s.widePartition();
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < s.n; i++) { const m = (s.tMin[i] + s.tMax[i]) * 0.5; if (m < lo) lo = m; if (m > hi) hi = m; }
    if (!(hi > lo)) { lo = s.range[0]; hi = s.range[1]; }
    const baseBins = 8192;
    this.engine.load({ n: s.n, tMin: s.tMin, tMax: s.tMax, flags: s.flags, sev: s.sev, maxDur, wide, baseLo: lo, baseW: (hi - lo) / baseBins, baseBins });
    this.keyIdx = []; for (let k = 0; k < s.n; k++) { const i = this.engine.order[k]; if (s.flags[i] & (FLAG.KEY | FLAG.CONFLICT)) this.keyIdx.push(i); }
    this.hyp = evaluateHypotheses(s);
    this.applyPivot(); this.applyFilter();
  }

  applyPivot() {
    this.pivot = this.store.pivot(this.view.pivot);
    this.engine.setLanes(this.pivot.lane, this.pivot.lanes.length);
    this.gaps = detectGaps(this);
  }
  setPivot(by) { this.view.pivot = by; this.applyPivot(); this.emit('pivot'); }

  applyFilter() {
    const f = this.filter, s = this.store;
    const text = f.text.trim().toLowerCase();
    if (f.asOf === Infinity && !f.minSev && !text && !f.hideInferred) { this.mask = null; }
    else {
      const m = this.mask = new Uint8Array(s.n);
      for (let i = 0; i < s.n; i++) {
        m[i] = s.known[i] <= f.asOf && s.sev[i] >= f.minSev && !(f.hideInferred && (s.flags[i] & FLAG.INFERRED))
          && (!text || (s.rows[i].label || '').toLowerCase().includes(text) || s.kinds.items[s.kind[i]].id.includes(text)) ? 1 : 0;
      }
    }
    this.engine.setMask(this.mask);
  }
  setFilter(patch) { Object.assign(this.filter, patch); this.applyFilter(); this.emit('filter'); }

  /** Toggle clock correction: shows what the raw, uncorrected timeline would have claimed. */
  setSkew(on) { this.store.applySkew = on; this.rebuild(); this.emit('clocks'); }
  /** Change one source's clock offset. Raw timestamps are never modified, so this is reversible. */
  setClockOffset(sourceId, offsetUs) { this.store.sources.get(sourceId).clock.offsetUs = offsetUs; this.rebuild(); this.emit('clocks'); }

  setView(t0, t1) {
    const [lo, hi] = this.store.range, span = hi - lo;
    const w = Math.min(Math.max(t1 - t0, 50), span * 1.2);
    const c = Math.min(Math.max((t0 + t1) / 2, lo - span * 0.1 + w / 2), hi + span * 0.1 - w / 2);
    this.view.t0 = c - w / 2; this.view.t1 = c + w / 2; this.emit('view');
  }
  zoom(factor, anchor) { const { t0, t1 } = this.view; this.setView(anchor - (anchor - t0) * factor, anchor + (t1 - anchor) * factor); }
  pan(dt) { this.setView(this.view.t0 + dt, this.view.t1 + dt); }
  fit() { const [lo, hi] = this.store.range, p = (hi - lo) * 0.02; this.setView(lo - p, hi + p); }

  select(i) { this.view.selected = i; this.emit('select'); }
  setHypothesis(id) { this.view.hypothesis = id; this.emit('hypothesis'); }

  /** Enter a narrative step: applies its window, as-of time and hypothesis. Returns the step. */
  goStep(k) {
    const steps = this.store.narrative.steps;
    if (!steps.length) return null;
    k = Math.max(0, Math.min(steps.length - 1, k));
    const st = steps[k]; this.view.step = k;
    if (st.hypothesis !== undefined) this.view.hypothesis = st.hypothesis;
    if (st.pivot && st.pivot !== this.view.pivot) { this.view.pivot = st.pivot; this.applyPivot(); }
    this.filter.asOf = st.asOf == null ? Infinity : st.asOf; this.applyFilter();
    this.emit('step');
    return st;
  }
  leaveStep() { this.view.step = -1; this.filter.asOf = Infinity; this.applyFilter(); this.emit('step'); }

  /** Indices cited by the active narrative step (empty when exploring freely). */
  cited() {
    const st = this.store.narrative.steps[this.view.step];
    if (!st) return [];
    return (st.cites || []).map((id) => this.store.eventIds.get(id)).filter((i) => i !== undefined);
  }

  /** Everything known about one event, for provenance panels and exports. */
  info(i) {
    const s = this.store, row = s.rows[i], src = s.sources.items[s.source[i]];
    return {
      index: i, id: row.id, label: row.label, kind: s.kinds.items[s.kind[i]].id, row,
      entity: s.entities.items[s.entity[i]], source: src,
      observed: !(s.flags[i] & FLAG.INFERRED), unanchored: !!(s.flags[i] & FLAG.UNANCHORED),
      conflict: !!(s.flags[i] & FLAG.CONFLICT), key: !!(s.flags[i] & FLAG.KEY),
      raw: [s.rawMin[i], s.rawMax[i]], corrected: [s.baseMin[i], s.baseMax[i]], interval: [s.tMin[i], s.tMax[i]],
      tightenedBy: (s.baseMax[i] - s.baseMin[i]) - (s.tMax[i] - s.tMin[i]),
      clockOffsetUs: s.applySkew ? src.clock.offsetUs : 0, learnedAt: s.known[i],
      causes: s.edges.filter((e) => e.b === i), effects: s.edges.filter((e) => e.a === i),
      stances: this.hyp.map((h) => ({ id: h.id, name: h.name, claim: h.byEvent.get(i) || null })).filter((x) => x.claim),
    };
  }
}
