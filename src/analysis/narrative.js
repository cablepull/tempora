// Narrative lint: a walkthrough is a set of claims, and every claim should rest on evidence.
import { FLAG } from '../core/store.js';

/** @returns {{level:'error'|'warn'|'info', step:number, message:string}[]} */
export function lintNarrative(tl) {
  const s = tl.store, steps = s.narrative.steps || [], out = [];
  const citedAnywhere = new Set();
  steps.forEach((st, k) => {
    const cites = st.cites || [];
    if (!cites.length) out.push({ level: 'warn', step: k, message: `"${st.title}" makes claims but cites no events` });
    let inferredOnly = cites.length > 0;
    for (const id of cites) {
      const i = s.eventIds.get(id);
      if (i === undefined) { out.push({ level: 'error', step: k, message: `"${st.title}" cites unknown event ${id}` }); continue; }
      citedAnywhere.add(i);
      if (!(s.flags[i] & FLAG.INFERRED)) inferredOnly = false;
      if (st.window && (s.tMax[i] < st.window[0] || s.tMin[i] > st.window[1]))
        out.push({ level: 'warn', step: k, message: `"${st.title}" cites ${id}, which lies outside the step's time window` });
      // Citing both ends of a contradicted constraint means the step is about the contradiction.
      const discussed = s.edges.some((e) => e.violated && (e.a === i || e.b === i) && cites.includes(s.rows[e.a].id) && cites.includes(s.rows[e.b].id));
      if ((s.flags[i] & FLAG.CONFLICT) && !discussed)
        out.push({ level: 'warn', step: k, message: `"${st.title}" cites ${id}, whose timestamp contradicts an ordering constraint` });
      if (st.asOf != null && s.known[i] > st.asOf)
        out.push({ level: 'error', step: k, message: `"${st.title}" cites ${id}, which was not yet known at the step's as-of time` });
      if (st.hypothesis) {
        const h = tl.hyp.find((x) => x.id === st.hypothesis), c = h && h.byEvent.get(i);
        if (c && c.stance === 'contradict' && !st.challenge) out.push({ level: 'warn', step: k, message: `"${st.title}" argues ${h.name} but cites ${id}, which contradicts it` });
      }
    }
    // A step that argues a hypothesis should cite at least one event that hypothesis makes a claim about.
    if (st.hypothesis && cites.length) {
      const h = tl.hyp.find((x) => x.id === st.hypothesis);
      if (h && !cites.some((id) => h.byEvent.has(s.eventIds.get(id)))) out.push({ level: 'warn', step: k, message: `"${st.title}" is written for ${h.id} but cites nothing ${h.id} makes a claim about` });
    }
    if (inferredOnly) out.push({ level: 'warn', step: k, message: `"${st.title}" rests only on inferred events` });
  });
  for (let i = 0; i < s.n; i++) {
    if ((s.flags[i] & FLAG.KEY) && !citedAnywhere.has(i))
      out.push({ level: 'info', step: -1, message: `key event ${s.rows[i].id} ("${s.rows[i].label}") is never mentioned in the narrative` });
  }
  return out;
}
