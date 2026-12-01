// Scenario builder. Scenarios are written in TRUE time; the builder then records each event the
// way its source would have: shifted by that source's clock error and truncated to its timestamp
// granularity. The library has to undo that, exactly as an investigator would.
// Everything is deterministic for a given seed, so examples are reproducible byte for byte.

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const H = 3.6e9;

export class Builder {
  constructor(meta, seed = 1) {
    this.meta = meta; this.year = meta.year; this.r = rng(seed);
    this.sources = []; this.entities = []; this.events = []; this.edges = []; this.gaps = [];
    this.hypotheses = []; this.steps = []; this.clusters = []; this.srcById = new Map();
  }

  /** 'MM-DD HH:MM[:SS[.ffffff]]' in the scenario year, or a full ISO string; returns µs UTC. */
  t(s) {
    if (typeof s === 'number') return s;
    const m = /^(?:(\d{4})-)?(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d)(?:\.(\d+))?)?$/.exec(s);
    if (!m) throw new Error(`bad time ${s}`);
    const ms = Date.UTC(+(m[1] || this.year), m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    return ms * 1e3 + (m[7] ? Math.round(Number('0.' + m[7]) * 1e6) : 0);
  }

  /** o: {off: clock offset µs, u: clock uncertainty µs, g: granularity µs, artifact, learned, note} */
  src(id, name, kind, o = {}) {
    // Origin: who put the data in front of the investigation. People and third parties supply;
    // everything else in these cases was collected directly.
    const given = kind === 'human' || kind === 'third-party';
    const s = { id, name, kind, granularityUs: o.g || 0, artifact: o.artifact || name,
      origin: o.origin || (kind === 'inference' ? 'Analyst inference' : kind === 'human' ? 'Reported by people' : kind === 'third-party' ? 'Supplied by a third party' : 'Collected by the investigation'),
      clock: { offsetUs: o.off || 0, uncertaintyUs: o.u || 0, note: o.note || '' } };
    if (o.supplied ?? given) s.supplied = true;
    if (o.verified) s.verified = o.verified;
    if (o.feeds) s.feeds = o.feeds;
    this.sources.push(s); this.srcById.set(id, { ...s, learned: o.learned ? this.t(o.learned) : null });
    return this;
  }
  ent(id, type, group, name) { this.entities.push({ id, name: name || id, type, group: group || type }); return this; }

  #stamp(source, trueUs) {
    const s = this.srcById.get(source);
    if (!s) throw new Error(`unknown source ${source}`);
    const raw = trueUs + s.clock.offsetUs;
    return s.granularityUs ? Math.floor(raw / s.granularityUs) * s.granularityUs : Math.round(raw);
  }
  #hash() { let h = ''; for (let i = 0; i < 4; i++) h += Math.floor(this.r() * 0xffffffff).toString(16).padStart(8, '0'); return h; }

  /**
   * A significant event. `when` is true time, or null for an event known only by its ordering.
   * o: {sev 0-5, inferred, u: extra uncertainty µs, raw, learned, key, rawTime: recorded time override}
   */
  key(id, when, entity, source, kind, label, o = {}) {
    const s = this.srcById.get(source);
    const e = { id, entity, source, kind, label, sev: o.sev ?? 3, key: o.key ?? (o.sev ?? 3) >= 4 };
    if (o.rawTime) e.t = this.t(o.rawTime);            // exactly what the artifact records, right or wrong
    else if (when == null) e.t = null;                 // known only by ordering
    else if (o.until) { e.tMin = this.#stamp(source, this.t(when)); e.tMax = this.#stamp(source, this.t(o.until)); }
    else e.t = this.#stamp(source, this.t(when));
    if (o.inferred) { e.observed = false; e.confidence = o.conf ?? 0.6; e.basis = o.basis || 'analyst inference'; }
    else { e.artifact = s.artifact; e.sha256 = this.#hash() + this.#hash(); }
    if (o.u) e.uncertaintyUs = o.u;
    if (o.raw) e.raw = o.raw;
    const learned = o.learned ? this.t(o.learned) : s.learned;
    if (learned != null) e.learnedAt = learned;
    if (o.note) e.note = o.note;
    this.events.push(e);
    return this;
  }

  /**
   * Background activity. kinds: [[kind, labelTemplate, values[]], ...]; '{x}' is replaced by a value.
   * o: {perHour, diurnal (0..1 night-time multiplier), tzH, sev}
   */
  noise(entity, source, kinds, from, to, o = {}) {
    const r = this.r, s = this.srcById.get(source);
    const a = this.t(from), b = this.t(to), rate = (o.perHour || 10) / H, night = o.diurnal ?? 0.2, tz = o.tzH || 0;
    const skip = this.gaps.filter((g) => g.source === source && (!g.entity || g.entity === entity));
    for (let t = a; ;) {
      t += -Math.log(1 - r()) / rate;
      if (t >= b) break;
      const d = new Date(t / 1e3 + tz * 3.6e6), h = d.getUTCHours(), wd = d.getUTCDay();
      const mult = (h >= 8 && h < 18 ? 1 : night) * (wd === 0 || wd === 6 ? Math.max(night, 0.35) : 1);
      if (r() > mult) continue;
      if (skip.some((g) => t >= g.t0 && t < g.t1)) continue;
      const k = kinds[Math.floor(r() * kinds.length)];
      const e = { t: this.#stamp(source, t), entity, source, kind: k[0], label: k[2] ? k[1].replace('{x}', k[2][Math.floor(r() * k[2].length)]) : k[1], sev: o.sev || 0 };
      if (s.learned != null) e.learnedAt = s.learned;
      this.events.push(e);
    }
    return this;
  }

  /** Regular sampled telemetry (fixed period with jitter), e.g. sensor or position reports. */
  series(entity, source, kind, from, to, periodUs, labelFn, o = {}) {
    const a = this.t(from), b = this.t(to), s = this.srcById.get(source);
    const skip = this.gaps.filter((g) => g.source === source && (!g.entity || g.entity === entity));
    for (let t = a, k = 0; t < b; t += periodUs, k++) {
      if (skip.some((g) => t >= g.t0 && t < g.t1)) continue;
      const tt = t + (this.r() - 0.5) * (o.jitter || 0);
      const e = { t: this.#stamp(source, tt), entity, source, kind, label: labelFn(tt, k), sev: 0 };
      if (s.learned != null) e.learnedAt = s.learned;
      this.events.push(e);
    }
    return this;
  }

  /** A silence nobody declared: background activity skips it, but the dataset does not say so. */
  silence(source, entity, from, to) { this.gaps.push({ source, entity, t0: this.t(from), t1: this.t(to), hidden: true }); return this; }
  /** cause: 'tamper' (default) | 'outage' | 'retention' | 'offline' | 'not-collected' | 'rollback' */
  gap(source, entity, from, to, reason, cause) { const g = { source, entity, t0: this.t(from), t1: this.t(to), reason, cause: cause || 'unknown' }; this.gaps.push(g); return this; }
  #ev(id) { const e = this.events.find((x) => x.id === id); if (!e) throw new Error(`unknown event ${id}`); return e; }
  /** Provenance: the events that `id` rests on (drawn as provenance links). */
  rests(id, on) { this.#ev(id).derivedFrom = on; return this; }
  /** Something that would raise confidence in `id`. status: open | requested | obtained | unavailable */
  raise(id, what, where, status = 'open') { const e = this.#ev(id); (e.wouldConfirm = e.wouldConfirm || []).push({ what, where, status }); return this; }
  cluster(id, name, events, note) { this.clusters.push({ id, name, events, note }); return this; }
  cause(from, to, note) { this.edges.push({ from, to, type: 'causal', note }); return this; }
  before(from, to, note, o = {}) { this.edges.push({ from, to, type: 'before', note, minGapUs: o.min, maxGapUs: o.max }); return this; }
  corr(from, to, note) { this.edges.push({ from, to, type: 'correlated', note }); return this; }

  /** claims: [[eventId, '+' | '-', weight, note], ...] */
  hyp(id, name, summary, claims) {
    this.hypotheses.push({ id, name, summary, claims: claims.map(([event, s, weight, note]) => ({ event, stance: s === '-' ? 'contradict' : 'support', weight, note })) });
    return this;
  }
  /** A claim about whether an entity is compromised (ADR 0002). Written on the entity, same shape as a hypothesis claim. */
  asset(entity, event, sign, weight, note) { this.#ev(event); const e = this.entities.find((x) => x.id === entity); if (!e) throw new Error(`unknown entity ${entity}`);
    (e.claims ||= []).push({ event, stance: sign === '-' ? 'contradict' : 'support', weight, note }); return this; }
  /** Put entities in a named scope (segment, team, system set). Separate from `group`, which orders lanes. */
  scope(name, ids) { for (const id of ids) { const e = this.entities.find((x) => x.id === id); if (!e) throw new Error(`unknown entity ${id}`); e.scope = name; } return this; }
  /** Add one claim to an existing hypothesis. sign: '+' supports, '-' contradicts. */
  claim(hyp, event, sign, weight, note) { this.#ev(event); const h = this.hypotheses.find((x) => x.id === hyp); if (!h) throw new Error(`unknown hypothesis ${hyp}`); h.claims.push({ event, stance: sign === '-' ? 'contradict' : 'support', weight, note }); return this; }
  step(title, text, window, cites, o = {}) {
    this.steps.push({ title, text, window: [this.t(window[0]), this.t(window[1])], cites, hypothesis: o.hyp === undefined ? undefined : o.hyp,
      asOf: o.asOf ? this.t(o.asOf) : null, view: o.view || '2d', challenge: !!o.challenge, pivot: o.pivot, ...(o.quiet ? { quiet: o.quiet } : {}) });
    return this;
  }

  build() {
    return { meta: this.meta, sources: this.sources, entities: this.entities, events: this.events, edges: this.edges,
      gaps: this.gaps.filter((g) => !g.hidden), clusters: this.clusters, hypotheses: this.hypotheses, narrative: { steps: this.steps } };
  }
}
