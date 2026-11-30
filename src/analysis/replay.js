// Replay: split a finished dataset into a starting case and a series of append() patches, ordered
// by when each event became known (`learnedAt`). Used to demonstrate and test live additions:
// replaying every patch must end in the same timeline as building the dataset in one go.
import { parseTime } from '../core/time.js';

/**
 * @param {object} dataset
 * @param {{start?: number, batches?: number, keep?: (event:object)=>boolean}} opts  `start`: share of the dated events present
 *   at the beginning; `keep`: events that must be in the starting case whatever their learnedAt (background volume, say)
 * @returns {{initial: object, patches: object[]}}
 */
export function splitForReplay(dataset, { start = 0.3, batches = 6, keep = null } = {}) {
  const events = dataset.events || [];
  const known = (e) => (e.learnedAt == null || (keep && keep(e)) ? -Infinity : parseTime(e.learnedAt));
  // Events with no learnedAt have always been known, so they are part of the starting case;
  // `start` is the share of the dated ones that are also present at the beginning.
  const order = events.map((e, k) => k).sort((a, b) => known(events[a]) - known(events[b]) || a - b);
  const undated = events.filter((e) => known(e) === -Infinity).length;
  const n0 = Math.min(events.length, Math.max(1, undated + Math.round((events.length - undated) * start)));
  const per = Math.max(1, Math.ceil((events.length - n0) / Math.max(1, batches)));
  const groups = [order.slice(0, n0)];
  for (let k = n0; k < order.length; k += per) groups.push(order.slice(k, k + per));

  const have = new Set(), has = (id) => have.has(id);
  const edges = [...(dataset.edges || [])], steps = [...((dataset.narrative && dataset.narrative.steps) || [])];
  const claims = (dataset.hypotheses || []).flatMap((h) => (h.claims || []).map((c) => ({ hypothesis: h.id, ...c })));
  const members = (dataset.clusters || []).flatMap((c) => (c.events || []).map((event) => ({ cluster: c, event })));
  const take = (list, ready) => { const out = []; for (let k = 0; k < list.length;) if (ready(list[k])) out.push(...list.splice(k, 1)); else k++; return out; };
  const parts = groups.map((g) => {
    const ev = g.slice().sort((a, b) => a - b).map((k) => events[k]);
    for (const e of ev) if (e.id != null) have.add(e.id);
    const byCluster = new Map();
    for (const m of take(members, (m) => has(m.event))) { if (!byCluster.has(m.cluster)) byCluster.set(m.cluster, []); byCluster.get(m.cluster).push(m.event); }
    return { events: ev, edges: take(edges, (e) => has(e.from) && has(e.to)), claims: take(claims, (c) => has(c.event)),
      steps: take(steps, (st) => (st.cites || []).every(has)), clusters: [...byCluster].map(([c, list]) => ({ ...c, events: list })) };
  });
  const first = parts[0];
  const initial = { ...dataset, events: first.events, edges: first.edges, clusters: first.clusters,
    hypotheses: (dataset.hypotheses || []).map((h) => ({ ...h, claims: first.claims.filter((c) => c.hypothesis === h.id).map(({ hypothesis, ...c }) => c) })),
    narrative: { ...(dataset.narrative || {}), steps: first.steps } };
  return { initial, patches: parts.slice(1) };
}
