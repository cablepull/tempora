// Columnar event store. All per-event numeric data lives in typed arrays so both
// engines (JS and WASM) can work on it without object traversal or copying per frame.
import { parseTime } from './time.js';

export const FLAG = { INFERRED: 1, UNANCHORED: 2, KEY: 4, CONFLICT: 8 };
export const NO_LANE = 0xffffffff;

class Dict {
  constructor() { this.ids = new Map(); this.items = []; }
  add(id, item) {
    if (this.ids.has(id)) throw new Error(`tempora: duplicate id "${id}"`);
    this.ids.set(id, this.items.length); this.items.push(item);
    return this.items.length - 1;
  }
  idx(id) { const i = this.ids.get(id); return i === undefined ? -1 : i; }
  get(id) { return this.items[this.idx(id)]; }
}

export class Store {
  /** @param {object} ds dataset, see docs/DATA-MODEL.md */
  constructor(ds) {
    this.meta = ds.meta || {};
    this.sources = new Dict(); this.entities = new Dict(); this.kinds = new Dict();
    this.eventIds = new Map();
    for (const s of ds.sources || []) {
      this.sources.add(s.id, { granularityUs: 0, coverage: null, ...s,
        clock: { offsetUs: 0, uncertaintyUs: 0, ...(s.clock || {}) } });
    }
    for (const e of ds.entities || []) this.entities.add(e.id, { type: 'entity', group: e.type || 'other', ...e });

    const ev = ds.events || [];
    const n = this.n = ev.length;
    this.rows = ev;                               // text and provenance stay as objects, looked up on demand
    this.rawMin = new Float64Array(n);            // as the source clock recorded it
    this.rawMax = new Float64Array(n);
    this.baseMin = new Float64Array(n);           // after clock correction, before constraint solving
    this.baseMax = new Float64Array(n);
    this.tMin = new Float64Array(n);              // final interval used by engines and renderers
    this.tMax = new Float64Array(n);
    this.known = new Float64Array(n);             // when the investigation learned of the event
    this.entity = new Uint32Array(n);
    this.source = new Uint32Array(n);
    this.kind = new Uint32Array(n);
    this.flags = new Uint8Array(n);
    this.sev = new Uint8Array(n);
    this.conf = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const e = ev[i];
      if (e.id != null) {
        if (this.eventIds.has(e.id)) throw new Error(`tempora: duplicate event id "${e.id}"`);
        this.eventIds.set(e.id, i);
      }
      const si = this.sources.idx(e.source), ei = this.entities.idx(e.entity);
      if (si < 0) throw new Error(`tempora: event ${e.id ?? i} references unknown source "${e.source}"`);
      if (ei < 0) throw new Error(`tempora: event ${e.id ?? i} references unknown entity "${e.entity}"`);
      this.source[i] = si; this.entity[i] = ei;
      let k = this.kinds.idx(e.kind || 'event');
      if (k < 0) k = this.kinds.add(e.kind || 'event', { id: e.kind || 'event' });
      this.kind[i] = k;
      const a = parseTime(e.tMin ?? e.t), b = parseTime(e.tMax ?? e.t);
      this.rawMin[i] = a; this.rawMax[i] = b;
      this.known[i] = e.learnedAt == null ? -Infinity : parseTime(e.learnedAt);
      this.sev[i] = e.sev | 0;
      this.conf[i] = e.confidence ?? 1;
      this.flags[i] = (e.observed === false ? FLAG.INFERRED : 0) | (Number.isNaN(a) ? FLAG.UNANCHORED : 0)
        | (e.key || (e.sev | 0) >= 4 ? FLAG.KEY : 0);
    }

    // Edges: causal and before edges are ordering constraints; correlated edges are display only.
    this.edges = (ds.edges || []).map((e) => {
      const a = this.eventIds.get(e.from), b = this.eventIds.get(e.to);
      if (a === undefined || b === undefined) throw new Error(`tempora: edge ${e.from} -> ${e.to} references unknown event`);
      return { ...e, a, b, type: e.type || 'causal' };
    });
    // Adjacency, so "what is connected to this event" never scans every edge.
    this.out = new Map(); this.inn = new Map();
    for (const e of this.edges) {
      if (!this.out.has(e.a)) this.out.set(e.a, []); this.out.get(e.a).push(e);
      if (!this.inn.has(e.b)) this.inn.set(e.b, []); this.inn.get(e.b).push(e);
    }
    // Provenance links: an event lists the events it rests on (derivedFrom). Unknown ids are
    // skipped here and reported by validate().
    this.restsOn = new Map(); this.supports = new Map(); this.prov = [];
    for (let i = 0; i < n; i++) {
      for (const id of ev[i].derivedFrom || []) {
        const j = this.eventIds.get(id); if (j === undefined || j === i) continue;
        if (!this.restsOn.has(i)) this.restsOn.set(i, []); this.restsOn.get(i).push(j);
        if (!this.supports.has(j)) this.supports.set(j, []); this.supports.get(j).push(i);
        this.prov.push([j, i]);
      }
    }
    this.clusters = (ds.clusters || []).map((c) => ({ ...c, name: c.name || c.id,
      idx: (c.events || []).map((id) => this.eventIds.get(id)).filter((x) => x !== undefined) }));
    this.hypotheses = ds.hypotheses || [];
    // Every claim, indexed by the event it is about: hypothesis claims and asset claims together,
    // so "what does this event bear on" is one lookup however many assets there are.
    this.claimsByEvent = new Map();
    const index = (kind, id, name, claims) => { for (const c of claims || []) { const i = this.eventIds.get(c.event); if (i === undefined) continue;
      if (!this.claimsByEvent.has(i)) this.claimsByEvent.set(i, []); this.claimsByEvent.get(i).push({ kind, id, name, claim: c }); } };
    for (const h of this.hypotheses) index('hypothesis', h.id, h.name, h.claims);
    for (const e of this.entities.items) index('asset', e.id, e.name || e.id, e.claims);
    const iw = this.meta.incidentWindow;
    this.incidentWindow = Array.isArray(iw) && iw.length === 2 ? iw.map((v) => parseTime(v)) : null;
    if (this.incidentWindow && !(this.incidentWindow[0] < this.incidentWindow[1])) this.incidentWindow = null;
    // Steps are normalised on the way in: times may be ISO strings or numbers, and `view` is
    // case-insensitive. Fewer ways to be wrong means generated datasets work first time.
    const tryTime = (v) => { try { const t = parseTime(v); return Number.isNaN(t) ? null : t; } catch { return null; } };
    this.narrative = { ...(ds.narrative || {}), steps: ((ds.narrative && ds.narrative.steps) || []).map((st) => ({ ...st,
      window: Array.isArray(st.window) && st.window.length === 2 ? st.window.map(tryTime) : null,
      asOf: st.asOf == null ? null : tryTime(st.asOf),
      view: typeof st.view === 'string' ? st.view.toLowerCase() : st.view,
      cites: st.cites || [] })) };
    for (const st of this.narrative.steps) if (st.window && (st.window[0] == null || st.window[1] == null)) st.window = null;
    this.declaredGaps = (ds.gaps || []).map((g) => ({ ...g, t0: parseTime(g.t0), t1: parseTime(g.t1) }));
    this.applySkew = true;
    this.rebuildTimes();
  }

  /**
   * Derive corrected intervals from raw source clocks.
   *   corrected = raw - source.clock.offsetUs
   *   lower bound widens by clock uncertainty; upper bound also by timestamp granularity
   *   (a timestamp truncated to 1 s means the true time lies in [t, t + 1 s)).
   * Unanchored events span the whole dataset until ordering constraints tighten them.
   */
  rebuildTimes() {
    const { n, rawMin, rawMax, baseMin, baseMax, source, flags } = this;
    const src = this.sources.items;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) {
      if (flags[i] & FLAG.UNANCHORED) continue;
      const s = src[source[i]], c = s.clock;
      const off = this.applySkew ? c.offsetUs : 0;
      const u = (this.applySkew ? c.uncertaintyUs : 0) + (this.rows[i].uncertaintyUs || 0);
      const a = rawMin[i] - off - u, b = rawMax[i] - off + u + s.granularityUs;
      baseMin[i] = a; baseMax[i] = b;
      if (a < lo) lo = a; if (b > hi) hi = b;
    }
    if (lo === Infinity) { lo = 0; hi = 1; }
    for (let i = 0; i < n; i++) if (flags[i] & FLAG.UNANCHORED) { baseMin[i] = lo; baseMax[i] = hi; }
    this.range = [lo, hi];
    this.tMin.set(baseMin); this.tMax.set(baseMax);
    for (let i = 0; i < n; i++) flags[i] &= ~FLAG.CONFLICT;
  }

  constraintArrays() {
    const cs = this.edges.filter((e) => e.type !== 'correlated' && !e.violated);
    const a = new Uint32Array(cs.length), b = new Uint32Array(cs.length);
    const minGap = new Float64Array(cs.length), maxGap = new Float64Array(cs.length);
    cs.forEach((e, i) => { a[i] = e.a; b[i] = e.b; minGap[i] = e.minGapUs || 0; maxGap[i] = e.maxGapUs ?? Infinity; });
    return { a, b, minGap, maxGap };
  }

  /**
   * Split events into "normal" and "wide". Engines binary-search a window using the longest
   * normal duration; a handful of very long intervals would otherwise force full scans.
   */
  widePartition() {
    const { n, tMin, tMax } = this;
    const dur = new Float64Array(n);
    for (let i = 0; i < n; i++) dur[i] = tMax[i] - tMin[i];
    const sorted = dur.slice().sort();
    const maxDur = n ? sorted[Math.min(n - 1, Math.floor(n * 0.995))] : 0;
    const wide = [];
    for (let i = 0; i < n; i++) if (dur[i] > maxDur) wide.push(i);
    return { maxDur, wide: Uint32Array.from(wide) };
  }

  /** Assign every event a lane under a pivot. Returns lane descriptors sorted by group, then label. */
  pivot(by = 'entity') {
    const lane = new Uint32Array(this.n);
    let keyOf, descOf;
    if (by === 'entity') { keyOf = (i) => this.entity[i]; descOf = (k) => { const e = this.entities.items[k]; return { key: e.id, label: e.name || e.id, group: e.group }; }; }
    else if (by === 'source') { keyOf = (i) => this.source[i]; descOf = (k) => { const s = this.sources.items[k]; return { key: s.id, label: s.name || s.id, group: s.kind || 'source' }; }; }
    else if (by === 'kind') { keyOf = (i) => this.kind[i]; descOf = (k) => { const id = this.kinds.items[k].id; return { key: id, label: id, group: id.split('.')[0] }; }; }
    else if (by === 'group') {
      const groups = new Map();
      keyOf = (i) => { const g = this.entities.items[this.entity[i]].group; if (!groups.has(g)) groups.set(g, groups.size); return groups.get(g); };
      descOf = (k) => { const g = [...groups.keys()][k]; return { key: g, label: g, group: 'groups' }; };
    } else if (by === 'origin') {
      // Who supplied the data: the label on the event or its source, with supplied data grouped apart.
      const keys = new Map(), meta = [];
      keyOf = (i) => { const row = this.rows[i], src = this.sources.items[this.source[i]];
        const label = row.origin ?? src.origin ?? 'origin not stated', supplied = !!(row.supplied ?? src.supplied), k = (supplied ? '1' : '0') + label;
        if (!keys.has(k)) { keys.set(k, meta.length); meta.push({ key: label, label, group: supplied ? '2 supplied' : '1 collected or not stated' }); }
        return keys.get(k); };
      descOf = (k) => meta[k];
      for (let i = 0; i < this.n; i++) keyOf(i);
    } else throw new Error(`tempora: unknown pivot "${by}"`);
    const seen = new Map();
    for (let i = 0; i < this.n; i++) { const k = keyOf(i); if (!seen.has(k)) seen.set(k, 0); seen.set(k, seen.get(k) + 1); }
    const descs = [...seen.keys()].map((k) => ({ k, ...descOf(k), count: seen.get(k) }));
    descs.sort((x, y) => x.group.localeCompare(y.group) || x.label.localeCompare(y.label));
    const remap = new Map(descs.map((d, idx) => [d.k, idx]));
    for (let i = 0; i < this.n; i++) lane[i] = remap.get(keyOf(i));
    return { by, lane, lanes: descs };
  }
}
