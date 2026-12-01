// Timeline: owns a Store, an engine and the view state. Renderers and UI only talk to this.
import { Store, FLAG } from './store.js';
import { parseTime } from './time.js';
import { JsEngine } from '../engine/js-engine.js';
import { WasmEngine } from '../engine/wasm-engine.js';
import { detectGaps } from '../analysis/coverage.js';
import { evaluateHypotheses } from '../analysis/hypotheses.js';
import { validate, ENUMS } from '../analysis/validate.js';
import { generateWalkthrough } from '../analysis/walkthrough.js';
import { lintNarrative } from '../analysis/narrative.js';
import { scopeLenses, readingList, STATUS as ASSET_STATUS } from '../analysis/assets.js';
import { DEFAULT_TIERS, tier, tierRank, corroboration, distinguishes, linchpins, originOf } from '../analysis/standing.js';

// A shallow, list-by-list copy: the timeline owns its lists (so append can change them) while
// event objects keep their identity, which is how selections and "new" marks survive a rebuild.
const copyData = (ds) => ({ ...ds, meta: { ...(ds.meta || {}) },
  sources: [...(ds.sources || [])], entities: [...(ds.entities || [])], events: [...(ds.events || [])], edges: [...(ds.edges || [])],
  gaps: [...(ds.gaps || [])], clusters: (ds.clusters || []).map((c) => ({ ...c, events: [...(c.events || [])] })),
  hypotheses: (ds.hypotheses || []).map((h) => ({ ...h, claims: [...(h.claims || [])] })),
  narrative: { ...(ds.narrative || {}), steps: [...((ds.narrative && ds.narrative.steps) || [])] } });

const NO_STORY = { id: 'none', name: 'No walkthrough: nothing is recorded for this asset', steps: [], generated: true };

export class Timeline {
  /**
   * @param {object} dataset
   * @param {{engine?: 'auto'|'js'|'wasm', wasm?: any}} opts  `wasm` is bytes, a Response or a Module
   */
  static async create(dataset, opts = {}) {
    const issues = validate(dataset);          // collected first, so they survive even if the build throws
    const data = copyData(dataset);
    const tl = new Timeline(new Store(data));
    tl.data = data; tl.issues = issues;
    tl.wasmSource = opts.wasm || null;
    await tl.setEngine(opts.engine || 'auto');
    return tl;
  }

  constructor(store) {
    this.store = store; this.listeners = new Set(); this.engine = null; this.rev = 0; this.dataRev = 0;
    this.view = { t0: 0, t1: 1, pivot: store.meta.defaultPivot || 'entity', step: -1, story: 'main', hypothesis: null, lensPinned: false, selected: -1, cluster: null, trace: false };
    if (!ENUMS.pivot.includes(this.view.pivot)) this.view.pivot = 'entity';
    this.issues = [];
    this.filter = { asOf: Infinity, minSev: 0, text: '', hideInferred: false };
    // The quiet view (ADR 0001). `hide` removes what does not bear on a hypothesis the reader chose.
    this.view.quiet = { hide: true, minTier: 'suspected', minSources: 1, undistinguishing: false };
    const mt = store.meta.tiers;
    this.tiers = mt && mt.correlated > 0 && mt.direct > mt.correlated ? { correlated: mt.correlated, direct: mt.direct } : { ...DEFAULT_TIERS };
    this.hiding = false;
    this.stats = { solve: null, conflicts: [] };
    // Live additions: what arrived or moved since the reader last acknowledged.
    this.fresh = new Set(); this.freshClaims = []; this.ghosts = new Map(); this.changes = [];
    this.scopeStack = []; this._lazyStories = new Map(); this._scopes = null; this.readSet = new Set(); this._reading = null;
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
      e.violated = e.type !== 'correlated' && (s.baseMin[e.a] + (e.minGapUs || 0) > s.baseMax[e.b]
        || (e.maxGapUs != null && s.baseMin[e.b] - e.maxGapUs > s.baseMax[e.a]));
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
    // Stories: the investigation as written, plus one generated walkthrough per hypothesis.
    this.stories = [{ id: 'main', name: 'The investigation', steps: s.narrative.steps }, ...this.hyp.map((h) => generateWalkthrough(this, h))];
    // Scopes: asset and group lenses are computed with the hypotheses; their stories on demand.
    this._scopes = null; this._lazyStories = new Map();
    if (!this.storyById(this.view.story)) { this.view.story = 'main'; this.view.step = -1; }
    if (this.view.hypothesis && !this.lens()) { this.view.hypothesis = null; this.view.lensPinned = false; }
    this.dataRev++;
    this.mask = null; this.hiding = false;
    this.applyPivot(); this.applyFilter();
  }

  applyPivot() {
    const spread = this.view.pivot === 'spread';
    const p = this.pivot = this.store.pivot(spread ? 'entity' : this.view.pivot);
    p.shown = p.lanes.length;
    if (spread) {
      // Lanes in the order the assets were compromised, so the picture follows the intrusion.
      const as = this.scopes().assess, s = this.store, key = (ln) => as.get(s.entities.idx(ln.key));
      const order = [...p.lanes.keys()].sort((a, b) => { const x = key(p.lanes[a]), y = key(p.lanes[b]); return (x.since ?? Number.MAX_VALUE) - (y.since ?? Number.MAX_VALUE) || y.rank - x.rank || a - b; }), to = new Uint32Array(p.lanes.length);
      order.forEach((old, now) => { to[old] = now; });
      for (let i = 0; i < p.lane.length; i++) p.lane[i] = to[p.lane[i]];
      p.lanes = order.map((k) => { const a = key(p.lanes[k]); return { ...p.lanes[k], group: a.since != null ? '1 compromised, in order' : a.status === 'not-assessable' ? '2 not assessable' : '3 ' + ASSET_STATUS[a.status].label.toLowerCase() }; });
      p.by = 'entity'; p.spread = true;
    }
    if (this.hiding && this.mask) {
      // Lanes with nothing left are folded: moved below the rest and not drawn.
      const m = this.mask, n = p.lanes.length, live = new Uint8Array(n);
      for (let i = 0; i < m.length; i++) if (m[i]) live[p.lane[i]] = 1;
      const order = [...p.lanes.keys()].sort((a, b) => live[b] - live[a] || a - b), to = new Uint32Array(n);
      order.forEach((old, now) => { to[old] = now; });
      for (let i = 0; i < p.lane.length; i++) p.lane[i] = to[p.lane[i]];
      p.lanes = order.map((k) => p.lanes[k]); p.shown = live.reduce((a, b) => a + b, 0);
    }
    this.engine.setLanes(this.pivot.lane, this.pivot.lanes.length);
    this.gaps = detectGaps(this);
  }
  setPivot(by) { if (!ENUMS.pivot.includes(by)) return; this.view.pivot = by; this.applyPivot(); this.emit('pivot'); }

  applyFilter() {
    const f = this.filter, s = this.store;
    const text = f.text.trim().toLowerCase();
    this._focusRev = -1;                           // selection may have changed since the last emit
    const rel = this.relevantSet(), was = this.hiding;
    this.hiding = !!rel;
    if (f.asOf === Infinity && !f.minSev && !text && !f.hideInferred && !rel) { this.mask = null; }
    else {
      const m = this.mask = new Uint8Array(s.n);
      for (let i = 0; i < s.n; i++) {
        m[i] = (!rel || rel.has(i)) && s.known[i] <= f.asOf && s.sev[i] >= f.minSev && !(f.hideInferred && (s.flags[i] & FLAG.INFERRED))
          && (!text || (s.rows[i].label || '').toLowerCase().includes(text) || s.kinds.items[s.kind[i]].id.includes(text)) ? 1 : 0;
      }
    }
    this.engine.setMask(this.mask);
    if (this.hiding || was) this.applyPivot();     // which lanes are folded depends on the mask
  }

  // ---- the quiet view --------------------------------------------------------------------------
  /**
   * What stays when the view hides, or null when nothing is hidden. The view hides when Hide is
   * on and the reader chose a hypothesis by hand, or the current step asks (quiet: "remove").
   * Kept: what the hypothesis has a weighted claim about (supporting claims subject to the
   * minimum strength and sources), every claim against it, contradicted events, linchpins, the
   * selection with what it is linked to, and what the current step cites.
   */
  relevantSet() {
    const q = this.view.quiet, h = this.hyp && this.lens();
    const st = this.view.step >= 0 ? this.steps()[this.view.step] : null;
    if (!h || !((q.hide && this.view.lensPinned) || (st && st.quiet === 'remove'))) return null;
    const set = new Set(), min = tierRank(q.minTier);
    for (const [i, claim] of h.byEvent) {
      const t = tier(this, claim, i);
      if (!t.tier) continue;
      if (claim.stance === 'contradict') { set.add(i); continue; }
      if (tierRank(t.tier) < min || corroboration(this, i).n < q.minSources) continue;
      if (q.undistinguishing) { const d = distinguishes(this, i); if (d && !d.distinguishes) continue; }
      set.add(i);
    }
    const s = this.store;
    for (const i of this.stats.conflicts) set.add(i);
    for (const e of s.edges) if (e.violated) { set.add(e.a); set.add(e.b); }
    for (const i of linchpins(this).events.keys()) set.add(i);
    if (this.view.selected >= 0 || this.view.cluster) for (const i of this.focus().set) set.add(i);
    if (st) for (const i of this.cited()) set.add(i);
    return set;
  }
  /** Change the quiet view: { hide, minTier, minSources, undistinguishing }. Stays as set. */
  setQuiet(patch) { Object.assign(this.view.quiet, patch); this.applyFilter(); this.emit('quiet'); }
  /** Move the tier thresholds for this session. The dataset is not changed. */
  setTiers(patch) { const t = { ...this.tiers, ...patch }; if (t.correlated > 0 && t.direct > t.correlated) { this.tiers = t; this.applyFilter(); this.emit('tiers'); } }
  /** How much of the case the current view shows. */
  hidden() {
    const total = this.store.n; let shown = total;
    if (this.mask) { shown = 0; for (let i = 0; i < total; i++) shown += this.mask[i]; }
    return { shown, total, hiding: this.hiding };
  }
  /** The view as a small description: enough, with the dataset, to reproduce what is shown or exported. */
  viewState() {
    const v = this.view;
    return { hypothesis: v.hypothesis, byHand: v.lensPinned, story: v.story, step: v.step, quiet: { ...v.quiet }, tiers: { ...this.tiers },
      filter: { ...this.filter, asOf: this.filter.asOf === Infinity ? null : this.filter.asOf }, pivot: v.pivot, applySkew: this.store.applySkew };
  }
  /** Apply a description from viewState(). Unknown or missing parts are left as they are. */
  applyView(vs = {}) {
    if (vs.tiers && vs.tiers.correlated > 0 && vs.tiers.direct > vs.tiers.correlated) this.tiers = { ...vs.tiers };
    if (vs.quiet) Object.assign(this.view.quiet, vs.quiet);
    if (vs.filter) Object.assign(this.filter, vs.filter, { asOf: vs.filter.asOf == null ? Infinity : vs.filter.asOf });
    if (vs.pivot && ENUMS.pivot.includes(vs.pivot)) this.view.pivot = vs.pivot;
    if (vs.story && this.storyById(vs.story)) this.view.story = vs.story;
    if (vs.step != null && vs.step >= 0 && this.steps()[vs.step]) this.view.step = vs.step;
    if (vs.hypothesis !== undefined) { this.view.hypothesis = this.lens(vs.hypothesis) ? vs.hypothesis : null; this.view.lensPinned = !!(vs.byHand && this.view.hypothesis); }
    this.applyPivot(); this.applyFilter(); this.emit('quiet');
  }
  setFilter(patch) { Object.assign(this.filter, patch); this.applyFilter(); this.emit('filter'); }

  /** Toggle clock correction: shows what the raw, uncorrected timeline would have claimed. */
  setSkew(on) { this.store.applySkew = on; this.rebuild(); this.emit('clocks'); }
  /** Change one source's clock offset. Raw timestamps are never modified, so this is reversible. */
  setClockOffset(sourceId, offsetUs) {
    this.store.sources.get(sourceId).clock.offsetUs = offsetUs;
    const k = this.data.sources.findIndex((x) => x.id === sourceId);          // keep the dataset in step, so a later append does not undo it
    if (k >= 0) this.data.sources[k] = { ...this.data.sources[k], clock: { ...(this.data.sources[k].clock || {}), offsetUs } };
    this.rebuild(); this.emit('clocks');
  }

  setView(t0, t1) {
    const [lo, hi] = this.store.range, span = hi - lo;
    const w = Math.min(Math.max(t1 - t0, 50), span * 1.2);
    const c = Math.min(Math.max((t0 + t1) / 2, lo - span * 0.1 + w / 2), hi + span * 0.1 - w / 2);
    this.view.t0 = c - w / 2; this.view.t1 = c + w / 2; this.emit('view');
  }
  zoom(factor, anchor) { const { t0, t1 } = this.view; this.setView(anchor - (anchor - t0) * factor, anchor + (t1 - anchor) * factor); }
  pan(dt) { this.setView(this.view.t0 + dt, this.view.t1 + dt); }
  fit() { const [lo, hi] = this.store.range, p = (hi - lo) * 0.02; this.setView(lo - p, hi + p); }

  select(i) { this.view.selected = i; if (i >= 0) this.view.cluster = null; if (this.hiding) this.applyFilter(); this.emit('select'); }
  /** Highlight a declared cluster as a set (clears any single selection). */
  selectCluster(id) { this.view.cluster = id; this.view.selected = -1; if (this.hiding) this.applyFilter(); this.emit('select'); }
  /** When on, a selection's related set follows the whole causal chain, not only direct links. */
  setTrace(on) { this.view.trace = !!on; if (this.hiding) this.applyFilter(); this.emit('select'); }

  // ---- stories and the hypothesis lens ----------------------------------------------------------
  /** The walkthrough being followed: the investigation, or the generated case for one hypothesis. */
  story() { return this.storyById(this.view.story) || this.stories[0]; }
  /** A walkthrough by id. Those for assets and groups are generated when first asked for. */
  storyById(id) {
    const st = this.stories.find((x) => x.id === id); if (st) return st;
    if (id === 'none') return NO_STORY;                 // a scope with nothing recorded has a page and no walkthrough
    if (typeof id !== 'string' || !id.startsWith('hyp:')) return null;
    if (this._lazyStories.has(id)) return this._lazyStories.get(id);
    const lens = this.scopes().lenses.get(id.slice(4)); if (!lens) return null;
    const story = generateWalkthrough(this, lens); this._lazyStories.set(id, story); return story;
  }

  // ---- scopes: case, group, asset (ADR 0002, 0003) ---------------------------------------------
  /** Asset assessments and the lenses for assets and groups, computed once per data revision and threshold set. */
  scopes() { const key = this.tiers.correlated + ':' + this.tiers.direct; if (!this._scopes || this._scopes.key !== key) { this._scopes = { key, ...scopeLenses(this) }; this._lazyStories = new Map(); } return this._scopes; }
  /** The lens being read through: a case hypothesis, or an asset or group ("asset:<id>", "group:<name>"). */
  lens(id = this.view.hypothesis) { if (id == null) return null; return this.hyp.find((h) => h.id === id) || (typeof id === 'string' && (id.startsWith('asset:') || id.startsWith('group:')) ? this.scopes().lenses.get(id) || null : null); }
  /** Where the reader is: { kind: 'case' } or { kind: 'group' | 'asset', id }. */
  scope() { return this.view.scope || { kind: 'case' }; }
  /** The path from the case to the current scope, for a breadcrumb. */
  scopePath() {
    const sc = this.scope(), path = [{ kind: 'case', label: this.store.meta.title || 'Case' }];
    if (sc.kind === 'group') path.push({ kind: 'group', id: sc.id, label: sc.id });
    if (sc.kind === 'asset') { const e = this.store.entities.get(sc.id); if (e && e.scope != null) path.push({ kind: 'group', id: e.scope, label: e.scope }); path.push({ kind: 'asset', id: sc.id, label: (e && e.name) || sc.id }); }
    return path;
  }
  /**
   * Open a narrower scope, remembering exactly where the reader was. The lens becomes the scope,
   * its walkthrough is generated, and the reader lands on the step sharing the evidence they came from.
   */
  pushScope(scope) {
    const id = scope.kind + ':' + scope.id, lens = this.lens(id);
    if (!lens && scope.kind !== 'case') { if (scope.kind !== 'asset' || this.store.entities.idx(scope.id) < 0) return false; }
    this.scopeStack.push(this.#place());
    this.#enterScope(scope, lens);
    return true;
  }
  /** Go back to where the reader was before the last pushScope. */
  popScope() {
    const p = this.scopeStack.pop(); if (!p) return false;
    Object.assign(this.view, { scope: p.scope, story: this.storyById(p.story) ? p.story : 'main', hypothesis: this.lens(p.hypothesis) ? p.hypothesis : null, lensPinned: p.lensPinned, selected: p.selected < this.store.n ? p.selected : -1, cluster: p.cluster });
    this.view.step = this.steps()[p.step] ? p.step : -1;
    if (p.pivot && p.pivot !== this.view.pivot) { this.view.pivot = p.pivot; this.applyPivot(); }
    const st = this.steps()[this.view.step]; this.filter.asOf = st && st.asOf != null ? st.asOf : Infinity;
    this.applyFilter(); this.view.t0 = p.t0; this.view.t1 = p.t1; this.emit('scope');
    return true;
  }
  /** Jump to a scope on the path (breadcrumb), unwinding the stack to it when it is there. */
  setScope(scope) {
    const same = (a, b) => a.kind === b.kind && a.id === b.id;
    for (let k = this.scopeStack.length - 1; k >= 0; k--) if (same(this.scopeStack[k].scope, scope)) { this.scopeStack.length = k + 1; return this.popScope(); }
    if (scope.kind === 'case') { this.scopeStack.length = 0; this.#enterScope({ kind: 'case' }, null); return true; }
    return this.pushScope(scope);
  }
  // ---- reading through (ADR 0003) -------------------------------------------------------------
  /** The whole case in reading order. `view.readOrder` is 'earliest' (default) or 'worst'. */
  reading() { const o = this.view.readOrder || 'earliest', key = this.dataRev + ':' + o + ':' + this.tiers.correlated + ':' + this.tiers.direct; if (!this._reading || this._reading.key !== key) this._reading = { key, ...readingList(this, o) }; return this._reading; }
  setReadOrder(o) { this.view.readOrder = o === 'worst' ? 'worst' : 'earliest'; this.emit('scope'); }
  #readKey(it) { return (it.scope.kind === 'case' ? 'case' : it.scope.kind + ':' + it.scope.id) + '|' + (it.story || '') + '|' + it.step; }
  /** Where the reader is in the reading order, or -1 when exploring off it. */
  readIndex() { const sc = this.scope(), v = this.view, items = this.reading().items;
    let k = items.findIndex((it) => it.scope.kind === sc.kind && it.scope.id === sc.id && (it.story || 'none') === v.story && it.step === v.step);
    if (k < 0 && v.step < 0) k = items.findIndex((it) => it.scope.kind === sc.kind && it.scope.id === sc.id) - 1;      // on a scope's page, before its first step
    return k; }
  /** Move along the reading order by one. Crossing into another scope keeps the breadcrumb and Back working. Returns the item, or null at either end. */
  readStep(dir = 1) {
    const items = this.reading().items, at = this.readIndex(), k = at + dir;
    if (k < 0 || k >= items.length) return null;
    const it = items[k], sc = this.scope();
    if (it.scope.kind !== sc.kind || it.scope.id !== sc.id) {
      this.scopeStack.length = 0;
      if (it.scope.kind !== 'case') { this.#enterScope({ kind: 'case' }, null); const e = it.scope.kind === 'asset' ? this.store.entities.get(it.scope.id) : null;
        if (e && e.scope != null && this.lens('group:' + e.scope)) { this.scopeStack.push(this.#place()); this.#enterScope({ kind: 'group', id: e.scope }, this.lens('group:' + e.scope)); }
        this.scopeStack.push(this.#place()); this.#enterScope(it.scope, this.lens(it.scope.kind + ':' + it.scope.id)); }
      else this.#enterScope({ kind: 'case' }, null);
    }
    if (it.step >= 0) this.goStep(it.step); else { this.view.step = -1; this.markRead(); this.emit('scope'); }
    return it;
  }
  /** Mark where the reader is as read. Called on every step entered; kept for this page only. */
  markRead() { const k = this.readIndex(), it = this.reading().items[k]; if (it) this.readSet.add(this.#readKey(it)); }
  /** How much has been read: of the whole case, or of one scope and what is inside it. */
  progress(scope) {
    const items = this.reading().items, groupOf = (it) => (it.scope.kind === 'asset' ? (this.store.entities.get(it.scope.id) || {}).scope : null);
    const mine = !scope || scope.kind === 'case' ? items : items.filter((it) => (it.scope.kind === scope.kind && it.scope.id === scope.id) || (scope.kind === 'group' && groupOf(it) === scope.id));
    return { read: mine.filter((it) => this.readSet.has(this.#readKey(it))).length, total: mine.length, skipped: this.reading().skipped };
  }
  #place() { const v = this.view; return { pivot: v.pivot, scope: this.scope(), story: v.story, step: v.step, hypothesis: v.hypothesis, lensPinned: v.lensPinned, selected: v.selected, cluster: v.cluster, t0: v.t0, t1: v.t1 }; }
  #enterScope(scope, lens) {
    const here = this.view.step >= 0 ? this.steps()[this.view.step] : null, mine = new Set(here ? here.cites || [] : []);
    if (this.view.selected >= 0 && this.store.rows[this.view.selected].id != null) mine.add(this.store.rows[this.view.selected].id);
    this.view.scope = scope; this.view.selected = -1; this.view.cluster = null; this.filter.asOf = Infinity;
    if (scope.kind === 'case') { this.view.story = 'main'; this.view.step = -1; this.view.hypothesis = null; this.view.lensPinned = false; }
    else {
      this.view.hypothesis = lens ? lens.id : null; this.view.lensPinned = !!lens;      // the reader opened it: the view follows
      this.view.story = lens ? 'hyp:' + lens.id : 'none'; this.view.step = -1;
      if (lens) { const steps = this.steps(); let best = 0, land = 0; steps.forEach((st, k) => { const n = (st.cites || []).filter((c) => mine.has(c)).length; if (n > best) { best = n; land = k; } }); if (steps.length) this.view.step = land; }
    }
    this.applyFilter(); this.emit('scope');
  }
  steps() { return this.story().steps; }

  /**
   * The lens: which hypothesis the evidence is being read through. Choosing one by hand pins it,
   * so stepping through a walkthrough no longer replaces the reader's choice.
   */
  setHypothesis(id, { pin = true } = {}) {
    this.view.hypothesis = id && this.lens(id) ? id : null;
    this.view.lensPinned = !!(pin && this.view.hypothesis);     // what the reader sets by hand stays set
    this.applyFilter();
    this.emit('hypothesis');
  }
  /** Give the lens back to the walkthrough: each step shows the hypothesis it was written for. */
  followStory() {
    this.view.lensPinned = false;
    const st = this.steps()[this.view.step];
    if (st && st.hypothesis !== undefined) this.view.hypothesis = this.lens(st.hypothesis) ? st.hypothesis : null;
    this.applyFilter();
    this.emit('hypothesis');
  }

  /**
   * Switch walkthrough and keep the reader's place: land on the step that shares the most evidence
   * with the current one, or failing that the nearest in time. Returns the step landed on, or -1.
   */
  setStory(id) {
    const to = this.storyById(id);
    if (!to) return -1;
    let land = -1;
    if (this.view.step >= 0 && to.steps.length) {
      const here = this.steps()[this.view.step], mine = new Set(here.cites || []);
      const mid = here.window ? (here.window[0] + here.window[1]) / 2 : (this.view.t0 + this.view.t1) / 2;
      let best = -1, bestDist = Infinity;
      to.steps.forEach((st, k) => {
        const share = (st.cites || []).filter((c) => mine.has(c)).length;
        const dist = st.window ? Math.abs((st.window[0] + st.window[1]) / 2 - mid) : Infinity;
        if (share > best || (share === best && dist < bestDist)) { best = share; bestDist = dist; land = k; }
      });
    }
    this.view.story = to.id;
    if (to.hypothesis && !this.view.lensPinned) this.view.hypothesis = to.hypothesis;     // a hypothesis chosen by hand stays
    if (land >= 0) this.goStep(land); else { this.view.step = -1; this.filter.asOf = Infinity; this.applyFilter(); this.emit('step'); }
    return land;
  }

  /** Enter a step of the current walkthrough: applies its as-of time, lanes and (unless pinned) hypothesis. */
  goStep(k) {
    const steps = this.steps();
    if (!steps.length) return null;
    k = Math.max(0, Math.min(steps.length - 1, k));
    const st = steps[k]; this.view.step = k;
    if (!this.view.lensPinned && st.hypothesis !== undefined) this.view.hypothesis = st.hypothesis != null && this.lens(st.hypothesis) ? st.hypothesis : null;
    if (ENUMS.pivot.includes(st.pivot) && st.pivot !== this.view.pivot) { this.view.pivot = st.pivot; this.applyPivot(); }   // unknown values are ignored
    this.view.selected = -1; this.view.cluster = null;
    this.filter.asOf = st.asOf == null ? Infinity : st.asOf; this.applyFilter();
    this.markRead();
    this.emit('step');
    return st;
  }
  leaveStep() { this.view.step = -1; this.filter.asOf = Infinity; this.applyFilter(); this.emit('step'); }

  /** Indices cited by the active step (empty when exploring freely). */
  cited() {
    const st = this.steps()[this.view.step];
    if (!st) return [];
    return (st.cites || []).map((id) => this.store.eventIds.get(id)).filter((i) => i !== undefined);
  }

  /**
   * The focus set: what the reader is currently being pointed at, and why each member belongs.
   * Origin is the selected event (with its connections), else a selected cluster, else the events
   * cited by the active step. Everything outside the set is "not related".
   * @returns {{origin:string|null, set:Set<number>, why:Map<number,string>, edges:Set<object>, prov:number[][]}}
   */
  focus() {
    if (this._focusRev === this.rev) return this._focus;
    const s = this.store, set = new Set(), why = new Map(), edges = new Set(), prov = [];
    const add = (i, reason) => { if (!set.has(i)) { set.add(i); why.set(i, reason); } };
    let origin = null;
    const sel = this.view.selected, cl = s.clusters.find((c) => c.id === this.view.cluster);
    if (sel >= 0) {
      origin = 'selection'; add(sel, 'selected');
      for (const e of s.inn.get(sel) || []) { edges.add(e); add(e.a, e.type === 'correlated' ? 'correlated with it' : e.type === 'causal' ? 'direct cause' : 'must come before it'); }
      for (const e of s.out.get(sel) || []) { edges.add(e); add(e.b, e.type === 'correlated' ? 'correlated with it' : e.type === 'causal' ? 'direct effect' : 'must come after it'); }
      for (const j of s.restsOn.get(sel) || []) { prov.push([j, sel]); add(j, 'evidence it rests on'); }
      for (const j of s.supports.get(sel) || []) { prov.push([sel, j]); add(j, 'inferred from it'); }
      if (this.view.trace) {
        for (const [adj, end, label] of [[s.inn, 'a', 'upstream in the chain'], [s.out, 'b', 'downstream in the chain']]) {
          const queue = [sel], seen = new Set([sel]);
          while (queue.length) {
            for (const e of adj.get(queue.pop()) || []) {
              if (e.type === 'correlated') continue;
              edges.add(e); const nx = e[end];
              if (!seen.has(nx)) { seen.add(nx); add(nx, label); queue.push(nx); }
            }
          }
        }
      }
    } else if (cl) {
      origin = 'cluster'; for (const i of cl.idx) add(i, `in cluster "${cl.name}"`);
    } else if (this.view.step >= 0) {
      origin = 'step'; for (const i of this.cited()) add(i, 'cited by this step');
    }
    if (origin && origin !== 'selection') {
      for (const i of set) for (const e of s.out.get(i) || []) if (set.has(e.b)) edges.add(e);
      for (const [a, b] of s.prov) if (set.has(a) && set.has(b)) prov.push([a, b]);
    }
    this._focusRev = this.rev;
    return (this._focus = { origin, set, why, edges, prov });
  }

  // ---- live additions ---------------------------------------------------------------------------
  #snapshot() {
    const s = this.store, iv = new Map(), inferred = new Set(), confirm = new Map();
    for (let i = 0; i < s.n; i++) {
      const id = s.rows[i].id; if (id == null) continue;
      iv.set(id, [s.tMin[i], s.tMax[i]]);
      if (s.flags[i] & FLAG.INFERRED) inferred.add(id);
      const got = (s.rows[i].wouldConfirm || []).filter((w) => w.status === 'obtained').length; if (got) confirm.set(id, got);
    }
    return { iv, inferred, confirm, conflicts: new Set(this.stats.conflicts.map((i) => s.rows[i].id)),
      rank: [...this.hyp].sort((a, b) => b.score - a.score).map((h) => h.id),
      lint: new Map(lintNarrative(this).filter((l) => l.level !== 'info').map((l) => [l.message, l.step])),
      gaps: this.gaps.map((g) => ({ ...g, laneKey: this.pivot.lanes[g.lane].key })),
      tiers: new Map(this.hyp.flatMap((h) => [...h.byEvent].map(([i, c]) => [h.id + '|' + s.rows[i].id, tier(this, c, i).tier]))),
      verified: new Map(s.sources.items.map((x) => [x.id, !!x.verified])),
      assets: new Map([...this.scopes().assess.values()].map((x) => [x.entity.id, x.status])) };
  }

  /**
   * Add to a live case. `patch` uses the dataset's own shapes:
   *   { sources, entities, events, edges, gaps, clusters, hypotheses, steps,
   *     claims: [{ hypothesis, event, stance, weight, note }], withdraw: { events: [ids] } }
   * An event whose id already exists is a revision, not an addition. The call is atomic: if the
   * result would not build, nothing changes and the error is thrown.
   *
   * Returns a change summary: what was added, revised, withdrawn and moved, and which conclusions
   * changed. The reader's view, selection and place in a walkthrough are left where they were.
   */
  append(patch = {}, opts = {}) {
    const now = opts.now ?? Date.now() * 1000;
    const before = this.#snapshot(), old = this.store, selRow = old.rows[this.view.selected] || null;
    const d = copyData(this.data);
    const at = new Map(); d.events.forEach((e, k) => { if (e.id != null) at.set(e.id, k); });
    const upsert = (list, items) => { for (const it of items || []) { const k = list.findIndex((x) => x.id === it.id); if (k < 0) list.push(it); else list[k] = { ...list[k], ...it, ...(it.clock ? { clock: { ...(list[k].clock || {}), ...it.clock } } : {}) }; } };
    upsert(d.sources, patch.sources); upsert(d.entities, patch.entities);
    const added = [], revised = [], replaced = new Map();
    for (const e of patch.events || []) {
      const k = e.id != null ? at.get(e.id) : undefined;
      if (k !== undefined) { const row = { ...d.events[k], ...e, revisedAt: now }; replaced.set(d.events[k], row); d.events[k] = row; revised.push(row); }
      else { const row = { ...e }; if (row.learnedAt == null) row.learnedAt = now; d.events.push(row); if (row.id != null) at.set(row.id, d.events.length - 1); added.push(row); }
    }
    const gone = new Set((patch.withdraw && patch.withdraw.events) || []), withdrawn = [];
    if (gone.size) {
      for (const e of d.events) if (gone.has(e.id)) withdrawn.push(e.id);
      d.events = d.events.filter((e) => !gone.has(e.id));
      d.edges = d.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to));
      for (const h of d.hypotheses) h.claims = h.claims.filter((c) => !gone.has(c.event));
    }
    const edgeKey = (e) => `${e.from}>${e.to}>${e.type || 'causal'}`, haveEdge = new Set(d.edges.map(edgeKey));
    for (const e of patch.edges || []) if (!haveEdge.has(edgeKey(e))) { d.edges.push(e); haveEdge.add(edgeKey(e)); }
    for (const g of patch.gaps || []) d.gaps.push(g);
    for (const c of patch.clusters || []) { const x = d.clusters.find((y) => y.id === c.id); if (x) { Object.assign(x, c, { events: [...new Set([...x.events, ...(c.events || [])])] }); } else d.clusters.push({ ...c, events: [...(c.events || [])] }); }
    for (const h of patch.hypotheses || []) { const x = d.hypotheses.find((y) => y.id === h.id); if (x) Object.assign(x, h, { claims: [...x.claims, ...(h.claims || [])] }); else d.hypotheses.push({ ...h, claims: [...(h.claims || [])] }); }
    const newClaims = [];
    for (const c of patch.claims || []) {
      if (c.entity != null) {                          // a claim about whether an asset is compromised
        const k = d.entities.findIndex((y) => y.id === c.entity); if (k < 0) continue;
        const claim = { event: c.event, stance: c.stance, weight: c.weight, note: c.note }, list = [...(d.entities[k].claims || [])], j = list.findIndex((y) => y.event === c.event);
        if (j >= 0) list[j] = claim; else list.push(claim);
        d.entities[k] = { ...d.entities[k], claims: list }; newClaims.push({ hypothesis: 'asset:' + c.entity, event: c.event, stance: c.stance });
        continue;
      }
      const h = d.hypotheses.find((y) => y.id === c.hypothesis); if (!h) continue;
      const claim = { event: c.event, stance: c.stance, weight: c.weight, note: c.note }, k = h.claims.findIndex((y) => y.event === c.event);
      if (k >= 0) h.claims[k] = claim; else h.claims.push(claim);
      newClaims.push({ hypothesis: h.id, event: c.event, stance: c.stance });
    }
    for (const st of patch.steps || []) d.narrative.steps.push(st);

    const store = new Store(d);                       // throws on a bad patch, before anything is changed
    store.applySkew = old.applySkew;
    this.data = d; this.store = store; this.issues = validate(d);
    this.rebuild();

    // Keep the reader's selection on the same event, and remember what is new and what moved.
    const now2 = selRow ? (replaced.get(selRow) || selRow) : null;
    this.view.selected = now2 ? store.rows.indexOf(now2) : -1;
    for (const [oldRow, row] of replaced) { if (this.fresh.delete(oldRow)) this.fresh.add(row); if (this.ghosts.has(oldRow)) { this.ghosts.set(row, this.ghosts.get(oldRow)); this.ghosts.delete(oldRow); } }
    for (const row of added) this.fresh.add(row);
    for (const row of revised) this.fresh.add(row);
    for (const c of newClaims) this.freshClaims.push(c);
    const moved = [];
    for (const [id, was] of before.iv) {
      const i = store.eventIds.get(id); if (i === undefined) continue;
      if (Math.abs(store.tMin[i] - was[0]) > 0.5 || Math.abs(store.tMax[i] - was[1]) > 0.5) {
        moved.push({ id, from: was, to: [store.tMin[i], store.tMax[i]] });
        if (!this.ghosts.has(store.rows[i])) this.ghosts.set(store.rows[i], was);
      }
    }

    // What this changes.
    const conclusions = [], say = (kind, message, events = [], extra = {}) => conclusions.push({ kind, message, events, ...extra });
    const conflictsNow = new Set(this.stats.conflicts.map((i) => store.rows[i].id));
    const fresh = [...conflictsNow].filter((id) => !before.conflicts.has(id));
    if (fresh.length) say('contradiction', `New contradiction: ${fresh.join(' and ')} violate an ordering constraint. One timestamp, clock offset or assumption is wrong.`, fresh);
    const cleared = [...before.conflicts].filter((id) => !conflictsNow.has(id) && store.eventIds.has(id));
    if (cleared.length) say('resolved', `No longer contradicted: ${cleared.join(', ')}.`, cleared);
    for (const id of before.inferred) { const i = store.eventIds.get(id); if (i !== undefined && !(store.flags[i] & FLAG.INFERRED)) say('confirmed', `${id} was inferred and is now observed: ${store.rows[i].label}`, [id]); }
    for (let i = 0; i < store.n; i++) {
      const row = store.rows[i], got = (row.wouldConfirm || []).filter((w) => w.status === 'obtained').length;
      if (row.id != null && got > (before.confirm.get(row.id) || 0) && before.iv.has(row.id)) say('obtained', `Evidence that would raise confidence in ${row.id} has been obtained.`, [row.id]);
    }
    const rank = [...this.hyp].sort((a, b) => b.score - a.score).map((h) => h.id);
    if (before.rank.length && rank.join() !== before.rank.join() && rank.length === before.rank.length) say('ranking', rank[0] !== before.rank[0] ? `Hypothesis ranking changed: ${rank[0]} is now ahead of ${before.rank[0]}.` : `Hypothesis ranking changed: now ${rank.join(', ')}.`);
    if (withdrawn.length) say('withdrawn', `Evidence withdrawn: ${withdrawn.join(', ')}.`, []);
    for (const g of patch.gaps || []) say('gap', `New evidence gap declared on ${(store.sources.get(g.source) || {}).name || g.source}: ${g.reason || g.cause || 'no reason given'}`, [], { window: [parseTime(g.t0), parseTime(g.t1)] });
    const filled = new Map(), addedSet = new Set(added), where = new Map();
    if (before.gaps.length && added.length) for (let i = 0; i < store.n; i++) if (addedSet.has(store.rows[i])) where.set(store.rows[i], i);
    for (const row of where.keys()) {
      const i = where.get(row);
      for (const g of before.gaps) {
        if (store.tMax[i] < g.t0 || store.tMin[i] > g.t1) continue;
        const hit = g.kind === 'declared' ? g.source === row.source && (!g.entity || g.entity === row.entity)
          : (this.pivot.by === 'entity' && g.laneKey === row.entity) || (this.pivot.by === 'source' && g.laneKey === row.source);
        if (hit) { const key = `${g.kind}|${g.source || g.laneKey}|${g.t0}`; if (!filled.has(key)) filled.set(key, { g, ids: [] }); if (row.id != null) filled.get(key).ids.push(row.id); filled.get(key).n = (filled.get(key).n || 0) + 1; }
      }
    }
    for (const { g, ids, n } of filled.values()) say('gap-evidence', `${n} new event${n === 1 ? ' falls' : 's fall'} inside a period that had no evidence (${g.kind === 'declared' ? g.sourceName || g.source : g.laneKey}).`, ids.slice(0, 12), { window: [g.t0, g.t1] });
    for (const h of this.hyp) for (const [i, c] of h.byEvent) {
      const id = store.rows[i].id, key = h.id + '|' + id; if (!before.tiers.has(key)) continue;
      const was = before.tiers.get(key), now = tier(this, c, i).tier;
      if (was !== now) say('standing', `${id} for ${h.id}: ${was || 'no weight'} to ${now || 'no weight'}.`, [id]);
    }
    for (const x of this.scopes().assess.values()) { const was = before.assets.get(x.entity.id); if (was && was !== x.status) say('asset', `${x.entity.name || x.entity.id}: ${was.replace('-', ' ')} to ${x.status.replace('-', ' ')}.`, [...x.byEvent.keys()].map((i) => store.rows[i].id).filter((v) => v != null).slice(0, 6), { asset: x.entity.id }); }
    for (const x of store.sources.items) if (before.verified.has(x.id) && before.verified.get(x.id) !== !!x.verified) say('standing', `${x.name || x.id} is ${x.verified ? 'now verified' : 'no longer marked as verified'}.`, []);
    for (const l of lintNarrative(this)) if (l.level !== 'info' && !before.lint.has(l.message)) say('step', `A walkthrough step needs review: ${l.message}`, [], { step: l.step });

    const summary = { at: now, added: added.length, revised: revised.map((r) => r.id), withdrawn, moved, conclusions,
      addedIds: added.map((r) => r.id).filter((x) => x != null), claims: newClaims };
    this.changes.push(summary);
    this.emit('data');
    return summary;
  }

  /** Indices of events that are new or revised since the last acknowledge(). */
  freshIdx() {
    if (this._freshRev !== this.dataRev) {
      const s = this.store, idx = [], ghost = new Map();
      if (this.fresh.size || this.ghosts.size) for (let i = 0; i < s.n; i++) { if (this.fresh.has(s.rows[i])) idx.push(i); const g = this.ghosts.get(s.rows[i]); if (g) ghost.set(i, g); }
      this._fresh = idx; this._ghost = ghost; this._freshSet = new Set(idx); this._freshRev = this.dataRev;
    }
    return this._fresh;
  }
  freshSet() { this.freshIdx(); return this._freshSet; }
  /** Previous intervals of events that moved since the last acknowledge(), by index. */
  ghostIdx() { this.freshIdx(); return this._ghost; }

  /**
   * What became relevant, in rings from quiet to loud: everything new, new in view, new and
   * connected to the focus, new on the lens hypothesis, and conclusions that changed.
   */
  notices() {
    const s = this.store, idx = this.freshIdx(), { t0, t1 } = this.view, f = this.focus(), mask = this.mask;
    const inView = idx.filter((i) => s.tMax[i] >= t0 && s.tMin[i] <= t1 && (!mask || mask[i]));
    const touches = (i) => f.set.has(i) || (s.out.get(i) || []).some((e) => f.set.has(e.b)) || (s.inn.get(i) || []).some((e) => f.set.has(e.a))
      || (s.restsOn.get(i) || []).some((j) => f.set.has(j)) || (s.supports.get(i) || []).some((j) => f.set.has(j));
    const connected = f.set.size ? idx.filter(touches) : [];
    const h = this.lens(), onHyp = { support: 0, contradict: 0, events: [] };
    if (h) {
      const seen = new Set();
      for (const i of idx) { const c = h.byEvent.get(i); if (c) { onHyp[c.stance === 'contradict' ? 'contradict' : 'support']++; onHyp.events.push(i); seen.add(s.rows[i].id); } }
      for (const c of this.freshClaims) if (c.hypothesis === h.id && !seen.has(c.event)) { const i = s.eventIds.get(c.event); if (i !== undefined) { onHyp[c.stance === 'contradict' ? 'contradict' : 'support']++; onHyp.events.push(i); seen.add(c.event); } }
    }
    const hiddenNew = this.hiding && mask ? idx.filter((i) => !mask[i]).length : 0;
    return { total: idx.length, hiddenNew, inView, connected, hypothesis: h ? { id: h.id, ...onHyp } : null,
      conclusions: this.changes.flatMap((c) => c.conclusions), moved: this.ghosts.size, batches: this.changes.length };
  }
  /** The reader has seen the additions: clear the "new" and "moved" marks and the change list. */
  acknowledge() { this.fresh.clear(); this.freshClaims = []; this.ghosts.clear(); this.changes = []; this.dataRev++; this.emit('data'); }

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
      causes: s.inn.get(i) || [], effects: s.out.get(i) || [],
      restsOn: s.restsOn.get(i) || [], supports: s.supports.get(i) || [], wouldConfirm: row.wouldConfirm || [],
      clusters: s.clusters.filter((c) => c.idx.includes(i)),
      origin: originOf(s, i), corroboration: corroboration(this, i), distinguishes: distinguishes(this, i), linchpin: linchpins(this).events.get(i) || null,
      fresh: this.fresh.has(row), revised: row.revisedAt != null, movedFrom: this.ghosts.get(row) || null,
      stances: this.hyp.map((h) => ({ id: h.id, name: h.name, claim: h.byEvent.get(i) || null })).filter((x) => x.claim).map((x) => ({ ...x, ...tier(this, x.claim, i) })),
    };
  }
}
