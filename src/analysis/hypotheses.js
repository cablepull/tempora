// Competing hypotheses over one evidence set. A hypothesis is a list of claims, each tying an
// event to a stance. Scoring is deliberately simple and inspectable: weighted support minus
// weighted contradiction, plus the list of key events the hypothesis says nothing about.
// Weights run from 0 to 3 (see standing.js). A claim with no weight scores 0: it is a fact
// attached to the hypothesis that supports nothing.
import { FLAG } from '../core/store.js';

export function evaluateHypotheses(store) {
  return store.hypotheses.map((h) => {
    const byEvent = new Map(); let support = 0, contradict = 0; const dangling = [];
    for (const c of h.claims || []) {
      const i = store.eventIds.get(c.event);
      if (i === undefined) { dangling.push(c.event); continue; }
      const w = (typeof c.weight === 'number' && c.weight > 0 ? Math.min(3, c.weight) : 0) * store.conf[i];
      if (c.stance === 'contradict') contradict += w; else support += w;
      byEvent.set(i, c);
    }
    const unexplained = [];
    for (let i = 0; i < store.n; i++) if ((store.flags[i] & FLAG.KEY) && !byEvent.has(i)) unexplained.push(i);
    return { id: h.id, name: h.name, summary: h.summary || '', color: h.color, support, contradict,
      score: support - contradict, unexplained, dangling, byEvent };
  });
}
