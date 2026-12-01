// Generated hypothesis walkthroughs. Every hypothesis gets its own story, built only from its
// claims: claimed events in time order, grouped by declared cluster or by closeness in time.
// A story that argues one side is advocacy, so every generated story ends with what the
// hypothesis cannot explain.
import { FLAG } from '../core/store.js';
import { fmtTime, US } from '../core/time.js';

const list = (items, n = 4) => items.slice(0, n).join('; ') + (items.length > n ? `; and ${items.length - n} more` : '');

export function generateWalkthrough(tl, hyp) {
  const s = tl.store, claims = [...hyp.byEvent].map(([i, claim]) => ({ i, claim })).sort((a, b) => s.tMin[a.i] - s.tMin[b.i] || a.i - b.i);
  const steps = [];
  if (claims.length) {
    const lo = s.tMin[claims[0].i], hi = Math.max(...claims.map((c) => s.tMax[c.i])), near = Math.max((hi - lo) / 8, US.min);
    const clusterOf = (i) => { const c = s.clusters.find((x) => x.idx.includes(i)); return c ? c : null; };
    // One step per declared cluster; events outside any cluster are grouped by closeness in time.
    const byCluster = new Map(); let loose = null;
    for (const c of claims) {
      const cl = clusterOf(c.i);
      let g;
      if (cl) { g = byCluster.get(cl); if (!g) { g = { cluster: cl, items: [], start: s.tMin[c.i], end: -Infinity }; byCluster.set(cl, g); steps.push(g); } }
      else { if (!loose || s.tMin[c.i] - loose.end > near) { loose = { cluster: null, items: [], start: s.tMin[c.i], end: -Infinity }; steps.push(loose); } g = loose; }
      g.items.push(c); g.end = Math.max(g.end, s.tMax[c.i]);
    }
    // Order by the middle of each group, so one outlying (or forged) timestamp cannot reorder the story.
    const mid = (g) => { const t = g.items.map((x) => s.tMin[x.i]).sort((a, b) => a - b); return t[t.length >> 1]; };
    steps.sort((x, y) => mid(x) - mid(y));
  }
  const say = ({ i, claim }) => `${s.rows[i].id}: ${claim.note || s.rows[i].label}`;
  const span = (idx) => { let a = Infinity, b = -Infinity; for (const i of idx) { if (s.tMin[i] < a) a = s.tMin[i]; if (s.tMax[i] > b) b = s.tMax[i]; } const p = Math.max((b - a) * 0.15, 2 * US.min); return [a - p, b + p]; };
  const out = steps.map((g, k) => {
    const idx = g.items.map((x) => x.i), pro = g.items.filter((x) => x.claim.stance !== 'contradict'), con = g.items.filter((x) => x.claim.stance === 'contradict');
    const [a] = span(idx), day = fmtTime(a, US.d);
    const parts = [];
    if (pro.length) parts.push(`In its favour: ${list(pro.map(say))}.`);
    if (con.length) parts.push(`Against it: ${list(con.map(say))}.`);
    return { title: `${k + 1}. ${g.cluster ? g.cluster.name : 'Around ' + day}`, text: parts.join(' '), window: span(idx), cites: idx.map((i) => s.rows[i].id), hypothesis: hyp.id, generated: true };
  });
  // The closing step: what contradicts the hypothesis, and what it says nothing about.
  if (hyp.kind === 'group') {                        // a parent names each child in one line and links to it
    const members = [...hyp.members].sort((a, b) => (a.since ?? Infinity) - (b.since ?? Infinity) || b.rank - a.rank), ev = members.flatMap((a) => [...a.byEvent.keys()]);
    out.push({ title: `${out.length + 1}. The assets in ${hyp.label}`, text: members.map((a) => `${a.entity.name || a.entity.id}: ${a.label.toLowerCase()}${a.since != null ? ' since ' + fmtTime(a.since, US.min) : ''}.`).join(' '),
      window: ev.length ? span(ev) : [s.range[0], s.range[1]], cites: [], children: members.map((a) => a.entity.id), hypothesis: hyp.id, generated: true });
  }
  if (hyp.kind) {                                    // an asset or a group: the closing step says what limits the answer
    const against = claims.filter((x) => x.claim.stance === 'contradict').map((x) => x.i);
    out.push({ title: `${out.length + 1}. What limits this answer`, text: hyp.answer, window: against.length ? span(against) : claims.length ? span(claims.map((x) => x.i)) : [s.range[0], s.range[1]],
      cites: against.map((i) => s.rows[i].id), hypothesis: hyp.id, generated: true, closing: true });
    return { id: 'hyp:' + hyp.id, name: hyp.question, hypothesis: hyp.id, generated: true, scope: hyp.kind, steps: out };
  }
  const con = claims.filter((x) => x.claim.stance === 'contradict'), un = hyp.unexplained.filter((i) => s.rows[i].id != null);
  const closing = [...con.map((x) => x.i), ...un.slice(0, 8)];
  const text = (con.length ? `${con.length} event${con.length === 1 ? '' : 's'} contradict${con.length === 1 ? 's' : ''} this hypothesis: ${list(con.map(say))}. ` : 'No recorded evidence contradicts this hypothesis. ')
    + (un.length ? `It makes no claim about ${un.length} key event${un.length === 1 ? '' : 's'}, including ${list(un.slice(0, 8).map((i) => `${s.rows[i].id} (${s.rows[i].label})`), 3)}.` : 'It addresses every key event.');
  out.push({ title: `${out.length + 1}. What this hypothesis cannot explain`, text, window: closing.length ? span(closing) : [s.range[0], s.range[1]], cites: closing.map((i) => s.rows[i].id), hypothesis: hyp.id, generated: true, closing: true });
  return { id: 'hyp:' + hyp.id, name: `The case for ${hyp.id}: ${hyp.name}`, hypothesis: hyp.id, generated: true, steps: out };
}
