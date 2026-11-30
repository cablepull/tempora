// Relevance: one computed answer to "what bears on what the reader cares about?".
// The hypothesis lens, the hypothesis walkthroughs and the live notices all read from here, so
// they cannot disagree. Everything is derived from data the format already has: each
// hypothesis's claims about events.

/**
 * How a set of events bears on one hypothesis.
 * @returns {null | {hypothesis, support:{i,claim}[], contradict:{i,claim}[], silent:number[], state:'support'|'contradict'|'mixed'|'silent'}}
 */
export function relevance(tl, indices, hypId) {
  const h = tl.hyp.find((x) => x.id === hypId);
  if (!h) return null;
  const support = [], contradict = [], silent = [];
  for (const i of indices) {
    const claim = h.byEvent.get(i);
    if (!claim) silent.push(i); else (claim.stance === 'contradict' ? contradict : support).push({ i, claim });
  }
  const state = !support.length && !contradict.length ? 'silent' : support.length && contradict.length ? 'mixed' : support.length ? 'support' : 'contradict';
  return { hypothesis: h, support, contradict, silent, state };
}

/** Events in a time window that the hypothesis makes a claim about but `exclude` does not contain. */
export function omitted(tl, hypId, t0, t1, exclude = new Set()) {
  const h = tl.hyp.find((x) => x.id === hypId), s = tl.store, out = [];
  if (!h) return out;
  for (const [i, claim] of h.byEvent) if (!exclude.has(i) && s.tMax[i] >= t0 && s.tMin[i] <= t1) out.push({ i, claim });
  return out.sort((a, b) => s.tMin[a.i] - s.tMin[b.i] || a.i - b.i);
}

/** One state per step of a walkthrough, for the relevance strip. */
export function stepStates(tl, steps, hypId) {
  const s = tl.store;
  return steps.map((st) => { const r = relevance(tl, (st.cites || []).map((id) => s.eventIds.get(id)).filter((i) => i !== undefined), hypId); return r ? r.state : 'silent'; });
}

/** Events down, hypotheses across: the stance of every hypothesis on every event, or null. */
export function matrix(tl, indices) {
  return { hypotheses: tl.hyp.map((h) => h.id), rows: indices.map((i) => ({ i, cells: tl.hyp.map((h) => { const c = h.byEvent.get(i); return c ? c.stance : null; }) })) };
}
