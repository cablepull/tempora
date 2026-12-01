// Scopes and asset assessment (ADR 0002). "Is this asset compromised?" is one question asked of
// every entity. The author writes only evidence, as claims on the entity; the status is computed.
// An asset then behaves like a hypothesis every entity has built in: the same lens, the same
// tiers, the same generated walkthrough.
import { tier, tierRank, sourceGroups } from './standing.js';
import { fmtTime, US } from '../core/time.js';

export const STATUS = {
  confirmed: { label: 'Confirmed compromised', rank: 7 }, disputed: { label: 'Disputed', rank: 6 }, likely: { label: 'Likely compromised', rank: 5 },
  suspected: { label: 'Suspected', rank: 4 }, 'not-assessable': { label: 'Not assessable', rank: 3 }, 'no-evidence': { label: 'No evidence, with coverage', rank: 2 },
  cleared: { label: 'Cleared', rank: 1 },
};
const NAMES = ['none', 'suspected', 'correlated', 'direct'];

/** The status rule: compare the strongest tier on each side. Only direct evidence clears. */
export function statusFrom(forRank, againstRank, covered) {
  if (!forRank) return againstRank === 3 ? 'cleared' : covered ? 'no-evidence' : 'not-assessable';
  if (againstRank === 3) return forRank === 1 ? 'cleared' : 'disputed';
  if (forRank === 2 && againstRank === 2) return 'disputed';
  return forRank === 3 ? 'confirmed' : forRank === 2 ? 'likely' : 'suspected';
}

/** The period an asset must have been watched for "no evidence" to mean anything. */
export function incidentWindow(tl) {
  const s = tl.store, w = s.incidentWindow;
  if (w) return { t0: w[0], t1: w[1], assumed: false };
  let a = Infinity, b = -Infinity;
  for (const m of s.claimsByEvent.keys()) { if (s.flags[m] & 2) continue; if (s.tMin[m] < a) a = s.tMin[m]; if (s.tMax[m] > b) b = s.tMax[m]; }
  return a < b ? { t0: a, t1: b, assumed: true } : { t0: s.range[0], t1: s.range[1], assumed: true };
}

/**
 * Assess every entity. Returns a Map from entity index to
 *   { entity, status, label, since, for, against, top, coverage, sources, gaps, window, claims, byEvent, text }
 */
export function assessAssets(tl) {
  const s = tl.store, win = incidentWindow(tl), out = new Map();
  // Which sources watch which entity: inferred from events, or declared with sources[].covers.
  // A source that logged an entity once, months earlier, is not watching it now: it must have seen
  // the entity inside the window, or both before and after it.
  const watch = s.entities.items.map(() => new Set()), seen = new Map();
  for (let i = 0; i < s.n; i++) { if (s.flags[i] & 2) continue; const k = s.entity[i] * 65536 + s.source[i]; let v = seen.get(k) || 0;
    v |= s.tMax[i] < win.t0 ? 1 : s.tMin[i] > win.t1 ? 2 : 4; seen.set(k, v); }
  for (const [k, v] of seen) if (v & 4 || (v & 3) === 3) watch[Math.floor(k / 65536)].add(k % 65536);
  s.sources.items.forEach((src, k) => { for (const id of src.covers || []) { const e = s.entities.idx(id); if (e >= 0) watch[e].add(k); } });
  s.entities.items.forEach((ent, e) => {
    const byEvent = new Map(), f = { direct: 0, correlated: 0, suspected: 0 }, ag = { direct: 0, correlated: 0, suspected: 0 };
    let fr = 0, ar = 0, since = Infinity, unweighted = 0;
    for (const c of ent.claims || []) {
      const i = s.eventIds.get(c.event); if (i === undefined) continue;
      byEvent.set(i, c);
      const t = tier(tl, c, i).tier; if (!t) { unweighted++; continue; }
      const r = tierRank(t);
      if (c.stance === 'contradict') { ag[t]++; if (r > ar) ar = r; }
      else { f[t]++; if (r > fr) fr = r; if (r >= 2 && !(s.flags[i] & 2) && s.tMin[i] < since) since = s.tMin[i]; }
    }
    // Coverage: is there a source that watched this entity for the whole window with no gap?
    const gaps = [], srcs = [...watch[e]].filter((k) => s.sources.items[k].kind !== 'inference' && !/inference/.test(s.sources.items[k].kind || ''));
    let clear = 0;
    for (const k of srcs) {
      const sid = s.sources.items[k].id, mine = s.declaredGaps.filter((g) => g.source === sid && (!g.entity || g.entity === ent.id) && g.t1 > win.t0 && g.t0 < win.t1);
      if (mine.length) gaps.push(...mine.map((g) => ({ ...g, sourceName: s.sources.items[k].name || sid }))); else clear++;
    }
    const coverage = !srcs.length ? 'none' : clear ? 'full' : 'partial';
    const status = statusFrom(fr, ar, coverage === 'full'), label = STATUS[status].label;
    const cov = coverage === 'none' ? 'No source watches this asset.' : coverage === 'full' ? `${clear} of ${srcs.length} source${srcs.length === 1 ? '' : 's'} watched it for the whole incident window.`
      : `Every source that watches it has a gap inside the incident window (${gaps.length} gap${gaps.length === 1 ? '' : 's'}).`;
    const losing = fr && ar && status !== 'disputed' ? ` There is ${NAMES[status === 'cleared' ? fr : ar]} evidence the other way.` : '';
    const why = status === 'not-assessable' ? 'Nothing points to compromise, but that cannot be told apart from not having looked.'
      : status === 'no-evidence' ? 'Nothing points to compromise, and it was watched.'
      : status === 'cleared' ? 'Direct evidence shows it was not compromised.'
      : status === 'disputed' ? `Evidence at ${NAMES[Math.min(fr, ar)]} strength or above points both ways.`
      : `The strongest evidence for compromise is ${NAMES[fr]}.`;
    out.set(e, { index: e, entity: ent, status, label, rank: STATUS[status].rank, since: Number.isFinite(since) ? since : null, for: f, against: ag, top: [NAMES[fr], NAMES[ar]], unweighted,
      coverage, sources: srcs.map((k) => s.sources.items[k]), gaps, window: win, claims: byEvent.size, byEvent,
      text: `${label}${Number.isFinite(since) ? ' since ' + fmtTime(since, US.min) : ''}. ${why}${losing} ${cov}` });
  });
  return out;
}

const scoreOf = (tl, byEvent) => { let support = 0, contradict = 0; for (const [i, c] of byEvent) { const w = tier(tl, c, i).score; if (c.stance === 'contradict') contradict += w; else support += w; } return { support, contradict, score: support - contradict }; };

/** Lenses for assets and groups: objects shaped like a scored hypothesis, so one code path reads all three scopes. */
export function scopeLenses(tl) {
  const s = tl.store, assess = assessAssets(tl), lenses = new Map(), groups = new Map();
  for (const a of assess.values()) {
    const ent = a.entity, name = ent.name || ent.id;
    if (a.byEvent.size) lenses.set('asset:' + ent.id, { id: 'asset:' + ent.id, kind: 'asset', key: ent.id, name, label: name, byEvent: a.byEvent, ...scoreOf(tl, a.byEvent), unexplained: [], dangling: [],
      question: `Is ${name} compromised?`, answer: a.text, assessment: a });
    if (ent.scope != null) { if (!groups.has(ent.scope)) groups.set(ent.scope, []); groups.get(ent.scope).push(a); }
  }
  for (const [g, members] of groups) {
    const byEvent = new Map();
    for (const a of members) for (const [i, c] of a.byEvent) { const had = byEvent.get(i); if (!had || tier(tl, c, i).score > tier(tl, had, i).score) byEvent.set(i, { ...c, note: `${a.entity.name || a.entity.id}: ${c.note || ''}` }); }
    const worst = members.reduce((x, y) => (y.rank > x.rank ? y : x)), counts = {};
    for (const a of members) counts[a.status] = (counts[a.status] || 0) + 1;
    const since = Math.min(...members.map((a) => a.since ?? Infinity));
    const tally = Object.entries(counts).sort((x, y) => STATUS[y[0]].rank - STATUS[x[0]].rank).map(([k, n]) => `${n} ${STATUS[k].label.toLowerCase()}`).join(', ');
    lenses.set('group:' + g, { id: 'group:' + g, kind: 'group', key: g, name: g, label: g, byEvent, ...scoreOf(tl, byEvent), unexplained: [], dangling: [], members, worst: worst.status, counts,
      since: Number.isFinite(since) ? since : null, question: `How far did it reach in ${g}?`,
      answer: `${members.length} asset${members.length === 1 ? '' : 's'}: ${tally}.${Number.isFinite(since) ? ' Earliest compromise ' + fmtTime(since, US.min) + '.' : ''}` });
  }
  return { assess, lenses, groups };
}

/** Is an asset worth stopping at when reading through? It has evidence, or it could not be assessed. */
export const worthReading = (a) => a.claims > 0 || a.status === 'not-assessable';

/**
 * The reading order for a whole case (ADR 0003): the case's story, then each group and its
 * assets, then assets in no group. `order` is 'earliest' (the path of the intrusion) or 'worst'
 * (triage). Assets with nothing to say are skipped and counted.
 * @returns {{items:{scope:object, story:string|null, step:number, label:string}[], skipped:number}}
 */
const when = (a) => a.since ?? Number.MAX_VALUE;        // never Infinity: Infinity minus Infinity is not a number, and breaks a sort
export function readingList(tl, order = 'earliest') {
  const sc = tl.scopes(), items = [], by = order === 'worst'
    ? (a, b) => b.rank - a.rank || when(a) - when(b)
    : (a, b) => when(a) - when(b) || b.rank - a.rank;
  const steps = (scope, storyId, label) => { const st = storyId && tl.storyById(storyId); if (st && st.steps.length) st.steps.forEach((_, k) => items.push({ scope, story: storyId, step: k, label })); else items.push({ scope, story: storyId || null, step: -1, label }); };
  steps({ kind: 'case' }, 'main', tl.store.meta.title || 'Case');
  let skipped = 0;
  const asset = (a) => { if (!worthReading(a)) { skipped++; return; } const id = 'asset:' + a.entity.id; steps({ kind: 'asset', id: a.entity.id }, sc.lenses.has(id) ? 'hyp:' + id : null, a.entity.name || a.entity.id); };
  const groups = [...sc.lenses.values()].filter((l) => l.kind === 'group').map((l) => ({ l, since: l.since, rank: Math.max(...l.members.map((m) => m.rank)) })).sort(by);
  for (const { l } of groups) { steps({ kind: 'group', id: l.key }, 'hyp:' + l.id, l.label); [...l.members].sort(by).forEach(asset); }
  [...sc.assess.values()].filter((a) => a.entity.scope == null).sort(by).forEach(asset);
  return { items, skipped };
}
