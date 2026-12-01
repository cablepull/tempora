// Standing: how much a mark deserves. Three separate answers, each from one source of truth:
//   tier           what kind of support a claim is (suspected, correlated, direct), from its weight
//   corroboration  how many independent sources stand behind an event, counted from its links
//   origin         who put the data in front of the investigator, and whether it was checked
// Plus two marks computed from the same scores: evidence that does not tell the hypotheses apart,
// and linchpins, without which the leading hypothesis changes. See docs/adr/0001.
import { FLAG } from '../core/store.js';

export const TIERS = ['suspected', 'correlated', 'direct'];
export const DEFAULT_TIERS = { correlated: 1.5, direct: 2.5 };
const RANK = { suspected: 1, correlated: 2, direct: 3 };
export const tierRank = (t) => RANK[t] || 0;

const clampW = (w) => (typeof w === 'number' && w > 0 ? Math.min(3, w) : 0);

/**
 * The tier of one claim about one event: weight (0 to 3) times the event's confidence, against
 * the thresholds in force. A claim with no weight, or weight 0, has no tier.
 * @returns {{tier:string|null, score:number, weight:number, why:string}}
 */
export function tier(tl, claim, i) {
  const w = clampW(claim.weight), conf = tl.store.conf[i], score = w * conf;
  if (!w) return { tier: null, score: 0, weight: 0, why: 'no weight: attached to the hypothesis, supports nothing' };
  const th = tl.tiers, t = score >= th.direct ? 'direct' : score >= th.correlated ? 'correlated' : 'suspected';
  const asWritten = w >= 3 ? 'direct' : w >= 2 ? 'correlated' : 'suspected';
  let why = `weight ${claim.weight}`;
  if (t !== asWritten) why += conf < 1 ? `, on an event held at confidence ${+conf.toFixed(2)}` : ', under the thresholds in use';
  return { tier: t, score, weight: w, why };
}

/** Source index -> group. Sources joined by `feeds` (a relay of another source) are one group. */
export function sourceGroups(store) {
  const items = store.sources.items, g = items.map((_, k) => k);
  const find = (k) => { while (g[k] !== k) k = g[k] = g[g[k]]; return k; };
  items.forEach((s, k) => { const j = s.feeds == null ? -1 : store.sources.idx(s.feeds); if (j >= 0) g[find(k)] = find(j); });
  return Uint32Array.from(items.map((_, k) => find(k)));
}

/**
 * Independent sources behind one event: its own, plus those of events joined to it by a
 * correlated link or by provenance, one hop only. Counted in source groups, so ten alerts from
 * one sensor, or a relay of the same log, count once.
 * @returns {{n:number, sources:string[]}}
 */
export function corroboration(tl, i) {
  const c = cache(tl);
  let r = c.corro.get(i);
  if (r) return r;
  const s = tl.store, groups = new Map(), add = (j) => { const k = c.groups[s.source[j]]; if (!groups.has(k)) groups.set(k, s.sources.items[s.source[j]]); };
  add(i);
  for (const e of s.out.get(i) || []) if (e.type === 'correlated') add(e.b);
  for (const e of s.inn.get(i) || []) if (e.type === 'correlated') add(e.a);
  for (const j of s.restsOn.get(i) || []) add(j);
  for (const j of s.supports.get(i) || []) add(j);
  r = { n: groups.size, sources: [...groups.values()].map((x) => x.name || x.id) };
  c.corro.set(i, r);
  return r;
}

/** Who supplied an event's data. An event's own fields override its source's. */
export function originOf(store, i) {
  const row = store.rows[i], src = store.sources.items[store.source[i]];
  const supplied = !!(row.supplied ?? src.supplied), verified = row.verified ?? src.verified ?? null;
  return { label: row.origin ?? src.origin ?? null, supplied, verified, unverified: supplied && !verified };
}

/**
 * How much of a hypothesis stands at each tier, over all its claims or over `indices`.
 * @returns {{for:{direct,correlated,suspected}, against:{direct,correlated,suspected}, unweighted:number,
 *            sources:number, directFor:number, directUnverified:number}}
 */
export function tally(tl, hypId, indices) {
  const h = tl.hyp.find((x) => x.id === hypId);
  if (!h) return null;
  const s = tl.store, c = cache(tl), out = { for: { direct: 0, correlated: 0, suspected: 0 }, against: { direct: 0, correlated: 0, suspected: 0 },
    unweighted: 0, sources: 0, directFor: 0, directUnverified: 0 };
  const groups = new Set(), only = indices ? new Set(indices) : null;
  for (const [i, claim] of h.byEvent) {
    if (only && !only.has(i)) continue;
    const t = tier(tl, claim, i).tier;
    if (!t) { out.unweighted++; continue; }
    out[claim.stance === 'contradict' ? 'against' : 'for'][t]++;
    groups.add(c.groups[s.source[i]]);
    if (t === 'direct' && claim.stance !== 'contradict') { out.directFor++; if (originOf(s, i).unverified) out.directUnverified++; }
  }
  out.sources = groups.size;
  return out;
}

const signed = (tl, h, i) => { const c = h.byEvent.get(i); return c ? clampW(c.weight) * tl.store.conf[i] * (c.stance === 'contradict' ? -1 : 1) : null; };

/**
 * Does this event tell the hypotheses apart? Compares the signed scores of the hypotheses that
 * make a weighted claim about it. Null when fewer than two do.
 * @returns {{distinguishes:boolean, spread:number}|null}
 */
export function distinguishes(tl, i, minSpread = 1) {
  let lo = Infinity, hi = -Infinity, n = 0;
  for (const h of tl.hyp) { const v = signed(tl, h, i); if (v == null || v === 0) continue; n++; if (v < lo) lo = v; if (v > hi) hi = v; }
  return n < 2 ? null : { distinguishes: hi - lo >= minSpread, spread: hi - lo };
}

/**
 * Linchpins: single events without which the leading hypothesis changes, and whether the lead
 * survives without the data that was supplied by someone other than the investigator.
 * @returns {{leader:string|null, events:Map<number,string>, withoutSupplied:string|null}}
 */
export function linchpins(tl) {
  const c = cache(tl);
  if (c.linch) return c.linch;
  const hyp = tl.hyp, s = tl.store, events = new Map();
  const lead = (scores) => { let b = 0; for (let k = 1; k < scores.length; k++) if (scores[k] > scores[b]) b = k; return b; };
  if (hyp.length < 2) return (c.linch = { leader: hyp[0] ? hyp[0].id : null, events, withoutSupplied: null });
  const base = hyp.map((h) => h.score), L = lead(base);
  const claimed = new Set(); for (const h of hyp) for (const i of h.byEvent.keys()) claimed.add(i);
  const supplied = hyp.map(() => 0); let anySupplied = false;
  for (const i of claimed) {
    const d = hyp.map((h) => signed(tl, h, i) || 0);
    if (d.every((v) => v === 0)) continue;
    const without = lead(base.map((v, k) => v - d[k]));
    if (without !== L) events.set(i, hyp[without].id);
    if (originOf(s, i).supplied) { anySupplied = true; d.forEach((v, k) => { supplied[k] += v; }); }
  }
  const ws = anySupplied ? lead(base.map((v, k) => v - supplied[k])) : L;
  return (c.linch = { leader: hyp[L].id, events, withoutSupplied: ws !== L ? hyp[ws].id : null });
}

// Per data revision and threshold set: source groups, corroboration per event, linchpins.
function cache(tl) {
  const key = tl.dataRev + ':' + tl.tiers.correlated + ':' + tl.tiers.direct;
  if (!tl._standing || tl._standing.key !== key) tl._standing = { key, groups: sourceGroups(tl.store), corro: new Map(), linch: null };
  return tl._standing;
}

/** Everything about one event's standing under one hypothesis, for panels, marks and exports. */
export function standingOf(tl, i, hypId) {
  const h = tl.hyp.find((x) => x.id === hypId), claim = h ? h.byEvent.get(i) : null;
  return { claim: claim || null, ...(claim ? tier(tl, claim, i) : { tier: null, score: 0, weight: 0, why: '' }),
    corroboration: corroboration(tl, i), origin: originOf(tl.store, i), distinguishes: distinguishes(tl, i),
    linchpin: linchpins(tl).events.get(i) || null, inferred: !!(tl.store.flags[i] & FLAG.INFERRED) };
}
