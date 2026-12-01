// Dataset validator. Pure function over the raw dataset, safe to call before Timeline.create.
// It never throws: it returns every problem it can find, each with the path to the offending
// value, so a generated dataset can be fixed in one round instead of one error at a time.
//   error  the timeline would be wrong or would fail to build
//   warn   the timeline builds but says something the data does not support
//   info   worth a look
import { parseTime } from '../core/time.js';

export const ENUMS = {
  edgeType: ['causal', 'before', 'correlated'],
  gapCause: ['tamper', 'outage', 'retention', 'offline', 'not-collected', 'rollback', 'unknown'],
  stance: ['support', 'contradict'],
  view: ['2d', '3d'],
  pivot: ['entity', 'source', 'kind', 'group', 'origin', 'spread'],
  quiet: ['remove'],
  confirmStatus: ['open', 'requested', 'obtained', 'unavailable'],
};

const time = (v) => { try { return parseTime(v); } catch { return undefined; } };

/** @returns {{level:'error'|'warn'|'info', path:string, message:string}[]} */
export function validate(ds) {
  const out = [];
  const add = (level, path, message) => out.push({ level, path, message });
  if (!ds || typeof ds !== 'object') { add('error', '', 'dataset is not an object'); return out; }
  const ids = (list, path) => {
    const seen = new Set();
    (list || []).forEach((x, i) => {
      if (x == null || x.id == null || x.id === '') add('error', `${path}[${i}].id`, 'missing id');
      else if (seen.has(x.id)) add('error', `${path}[${i}].id`, `duplicate id "${x.id}"`);
      else seen.add(x.id);
    });
    return seen;
  };
  const sources = ids(ds.sources, 'sources'), entities = ids(ds.entities, 'entities');
  (ds.sources || []).forEach((s, i) => {
    if (!s.name) add('warn', `sources[${i}].name`, `source "${s.id}" has no name`);
    const c = s.clock || {};
    if (c.offsetUs && !c.note) add('warn', `sources[${i}].clock.note`, `source "${s.id}" has a clock offset with no note saying how it was measured`);
  });
  // Origin and relays (0.4).
  const feedsOf = new Map((ds.sources || []).map((s) => [s.id, s.feeds]));
  (ds.sources || []).forEach((s, i) => {
    if (s.feeds != null) {
      if (!sources.has(s.feeds)) add('error', `sources[${i}].feeds`, `source "${s.id}" feeds from unknown source ${JSON.stringify(s.feeds)}`);
      else { const seen = new Set([s.id]); for (let k = s.feeds; k != null; k = feedsOf.get(k)) { if (seen.has(k)) { add('error', `sources[${i}].feeds`, `source "${s.id}" is in a feeds loop`); break; } seen.add(k); } }
    }
    for (const [k, v] of [['origin', s.origin], ['supplied', s.supplied]]) if (v != null && typeof v !== (k === 'origin' ? 'string' : 'boolean')) add('error', `sources[${i}].${k}`, k === 'origin' ? 'origin is a text label' : 'supplied is true or false');
    if (s.verified != null && (typeof s.verified !== 'object' || !s.verified.how)) add('warn', `sources[${i}].verified`, `source "${s.id}": verified needs { by, how }, saying what it was checked against`);
  });
  const noOrigin = (ds.sources || []).filter((s) => s.origin == null && s.supplied == null).length;
  if (noOrigin && (ds.sources || []).length) add('info', 'sources', `${noOrigin} source${noOrigin === 1 ? ' does' : 's do'} not say where the data came from; add origin (a label) and supplied: true where someone else provided it`);
  if (ds.meta && ds.meta.tiers != null) { const t = ds.meta.tiers; if (typeof t !== 'object' || !(t.correlated > 0) || !(t.direct > t.correlated)) add('error', 'meta.tiers', 'meta.tiers needs { correlated, direct } with 0 < correlated < direct'); }
  (ds.entities || []).forEach((e, i) => { if (!e.name) add('info', `entities[${i}].name`, `entity "${e.id}" has no name; its id is shown instead`); });

  const events = new Map();
  (ds.events || []).forEach((e, i) => {
    const p = `events[${i}]`, name = e.id != null ? `event "${e.id}"` : `event ${i}`;
    if (e.id != null) { if (events.has(e.id)) add('error', `${p}.id`, `duplicate event id "${e.id}"`); else events.set(e.id, e); }
    if (!sources.has(e.source)) add('error', `${p}.source`, `${name} references unknown source ${JSON.stringify(e.source)}`);
    if (!entities.has(e.entity)) add('error', `${p}.entity`, `${name} references unknown entity ${JSON.stringify(e.entity)}`);
    if (!e.label) add('warn', `${p}.label`, `${name} has no label`);
    const hasT = e.t != null, hasSpan = e.tMin != null || e.tMax != null;
    for (const k of ['t', 'tMin', 'tMax', 'learnedAt']) if (e[k] != null && time(e[k]) === undefined) add('error', `${p}.${k}`, `${name}: unparseable time ${JSON.stringify(e[k])}`);
    if (hasSpan && (e.tMin == null || e.tMax == null)) add('error', p, `${name} needs both tMin and tMax`);
    else if (hasSpan && time(e.tMin) > time(e.tMax)) add('error', p, `${name}: tMin is after tMax`);
    if (!hasT && !hasSpan && e.observed !== false) add('error', `${p}.t`, `${name} is observed but has no timestamp. If nothing records when it happened, set observed: false and t: null`);
    if (e.observed === false && !e.basis) add('warn', `${p}.basis`, `${name} is inferred but gives no basis`);
    if (e.observed === false && e.sha256) add('warn', `${p}.sha256`, `${name} is inferred but carries an evidence hash`);
    if (e.sha256 != null && !/^[0-9a-f]{64}$/i.test(e.sha256)) add('warn', `${p}.sha256`, `${name}: sha256 is not 64 hex characters`);
    if (e.sev != null && !(Number.isInteger(e.sev) && e.sev >= 0 && e.sev <= 5)) add('warn', `${p}.sev`, `${name}: sev must be an integer from 0 to 5`);
    if (e.confidence != null && !(e.confidence >= 0 && e.confidence <= 1)) add('warn', `${p}.confidence`, `${name}: confidence must be between 0 and 1`);
    (e.wouldConfirm || []).forEach((w, j) => {
      if (!w || !w.what) add('warn', `${p}.wouldConfirm[${j}].what`, `${name}: a confidence-raiser must say what evidence would help`);
      if (w && w.status != null && !ENUMS.confirmStatus.includes(w.status)) add('warn', `${p}.wouldConfirm[${j}].status`, `${name}: status must be one of ${ENUMS.confirmStatus.join(', ')}`);
    });
  });
  (ds.events || []).forEach((e, i) => (e.derivedFrom || []).forEach((id, j) => {
    if (!events.has(id)) add('error', `events[${i}].derivedFrom[${j}]`, `derivedFrom references unknown event ${JSON.stringify(id)}`);
    else if (id === e.id) add('error', `events[${i}].derivedFrom[${j}]`, 'an event cannot be derived from itself');
  }));

  // An undated event that nothing bounds and nothing supports is usually an indicator that was
  // given an event it should not have.
  const tied = new Set();
  for (const e of ds.edges || []) if (e.type !== 'correlated') { tied.add(e.from); tied.add(e.to); }
  (ds.events || []).forEach((e, i) => {
    if (e.t == null && e.tMin == null && e.observed === false && !tied.has(e.id) && !(e.derivedFrom || []).length)
      add('warn', `events[${i}]`, `event ${JSON.stringify(e.id ?? i)} has no time, no ordering edge and no derivedFrom, so it is drawn across the whole case. If it stands for an indicator with no dated record, remove the event and keep only the entity`);
  });

  (ds.edges || []).forEach((e, i) => {
    for (const k of ['from', 'to']) if (!events.has(e[k])) add('error', `edges[${i}].${k}`, `edge references unknown event ${JSON.stringify(e[k])}`);
    if (e.type != null && !ENUMS.edgeType.includes(e.type)) add('error', `edges[${i}].type`, `edge type must be one of ${ENUMS.edgeType.join(', ')}`);
  });

  (ds.gaps || []).forEach((g, i) => {
    if (!sources.has(g.source)) add('error', `gaps[${i}].source`, `gap references unknown source ${JSON.stringify(g.source)}`);
    if (g.entity != null && !entities.has(g.entity)) add('error', `gaps[${i}].entity`, `gap references unknown entity ${JSON.stringify(g.entity)}`);
    const a = time(g.t0), b = time(g.t1);
    if (!(a < b)) add('error', `gaps[${i}]`, 'gap needs t0 before t1');
    if (g.cause == null) add('warn', `gaps[${i}].cause`, 'gap has no cause; it is shown as "cause unknown". State the cause, or set "unknown" deliberately');
    else if (!ENUMS.gapCause.includes(g.cause)) add('error', `gaps[${i}].cause`, `gap cause must be one of ${ENUMS.gapCause.join(', ')}`);
    if (!g.reason) add('warn', `gaps[${i}].reason`, 'gap has no reason');
  });

  const hyps = ids(ds.hypotheses, 'hypotheses');
  if ((ds.hypotheses || []).length === 1) add('info', 'hypotheses', 'only one hypothesis: include at least one alternative');
  (ds.hypotheses || []).forEach((h, i) => { const seen = new Set(); (h.claims || []).forEach((c, j) => { if (seen.has(c.event)) add('warn', `hypotheses[${i}].claims[${j}].event`, `${h.id} makes more than one claim about ${JSON.stringify(c.event)}; give each event one claim per hypothesis`); seen.add(c.event); }); });
  (ds.hypotheses || []).forEach((h, i) => (h.claims || []).forEach((c, j) => {
    if (!events.has(c.event)) add('error', `hypotheses[${i}].claims[${j}].event`, `claim references unknown event ${JSON.stringify(c.event)}`);
    if (!ENUMS.stance.includes(c.stance)) add('error', `hypotheses[${i}].claims[${j}].stance`, `stance must be one of ${ENUMS.stance.join(', ')}`);
    if (c.weight == null) add('info', `hypotheses[${i}].claims[${j}].weight`, `${h.id}'s claim about ${JSON.stringify(c.event)} has no weight, so it scores 0 and is hidden in the quiet view; use 1 (suspected), 2 (correlated) or 3 (direct)`);
    else if (typeof c.weight !== 'number' || c.weight < 0 || c.weight > 3) add('warn', `hypotheses[${i}].claims[${j}].weight`, `weight ${JSON.stringify(c.weight)} is outside 0 to 3: 1 suspected, 2 correlated, 3 direct, 0 supports nothing`);
    else if (c.weight >= 3 && events.has(c.event) && events.get(c.event).observed === false) add('info', `hypotheses[${i}].claims[${j}].weight`, `${h.id} makes a direct (3) claim about ${JSON.stringify(c.event)}, which is inferred; it will be drawn below direct`);
  }));

  ids(ds.clusters, 'clusters');
  (ds.clusters || []).forEach((c, i) => {
    if (!(c.events || []).length) add('warn', `clusters[${i}].events`, `cluster "${c.id}" has no events`);
    (c.events || []).forEach((id, j) => { if (!events.has(id)) add('error', `clusters[${i}].events[${j}]`, `cluster references unknown event ${JSON.stringify(id)}`); });
  });

  ((ds.narrative && ds.narrative.steps) || []).forEach((st, i) => {
    const p = `narrative.steps[${i}]`;
    if (!st.title) add('warn', `${p}.title`, 'step has no title');
    if (st.quiet != null && !ENUMS.quiet.includes(st.quiet)) add('error', `${p}.quiet`, `quiet must be "remove" or left out, got ${JSON.stringify(st.quiet)}`);
    if (st.view != null && !ENUMS.view.includes(String(st.view).toLowerCase())) add('error', `${p}.view`, `view must be "2d" or "3d", got ${JSON.stringify(st.view)}. It is ignored`);
    if (st.pivot != null && !ENUMS.pivot.includes(st.pivot)) add('error', `${p}.pivot`, `pivot must be one of ${ENUMS.pivot.join(', ')}, got ${JSON.stringify(st.pivot)}. It is ignored`);
    if (st.hypothesis != null && !hyps.has(st.hypothesis)) add('error', `${p}.hypothesis`, `unknown hypothesis ${JSON.stringify(st.hypothesis)}`);
    if (!Array.isArray(st.window) || st.window.length !== 2) add('error', `${p}.window`, 'window must be two times: [start, end]');
    else if (st.window.some((w) => w == null || time(w) === undefined || Number.isNaN(time(w)))) add('error', `${p}.window`, 'window has an unparseable time');
    else if (!(time(st.window[0]) < time(st.window[1]))) add('error', `${p}.window`, 'window start must be before its end');
    if (st.asOf != null && (time(st.asOf) === undefined || Number.isNaN(time(st.asOf)))) add('error', `${p}.asOf`, 'asOf is not a parseable time');
    (st.cites || []).forEach((id, j) => { if (!events.has(id)) add('error', `${p}.cites[${j}]`, `step cites unknown event ${JSON.stringify(id)}`); });
  });
  // Asset claims (ADR 0002): written on the entity, in the same shape as hypothesis claims.
  (ds.entities || []).forEach((e, i) => {
    if (e.claims != null && !Array.isArray(e.claims)) { add('error', `entities[${i}].claims`, 'claims is a list of { event, stance, weight, note }'); return; }
    const seen = new Set();
    (e.claims || []).forEach((c, j) => { const p = `entities[${i}].claims[${j}]`;
      if (!events.has(c.event)) add('error', `${p}.event`, `claim references unknown event ${JSON.stringify(c.event)}`);
      if (!ENUMS.stance.includes(c.stance)) add('error', `${p}.stance`, `stance must be one of ${ENUMS.stance.join(', ')}: support means the event points to "${e.id}" being compromised`);
      if (seen.has(c.event)) add('warn', `${p}.event`, `"${e.id}" has more than one claim about ${JSON.stringify(c.event)}`); seen.add(c.event);
      if (c.weight != null && (typeof c.weight !== 'number' || c.weight < 0 || c.weight > 3)) add('warn', `${p}.weight`, `weight ${JSON.stringify(c.weight)} is outside 0 to 3`); });
    if (e.scope != null && typeof e.scope !== 'string') add('error', `entities[${i}].scope`, 'scope is the name of the group this entity belongs to');
  });
  (ds.events || []).forEach((e, i) => { if (e.bearsOn != null) add('error', `events[${i}].bearsOn`, 'claims about an asset are written on the entity: entities[].claims: [{ event, stance, weight, note }]'); });
  (ds.sources || []).forEach((s, i) => (s.covers || []).forEach((id, j) => { if (!entities.has(id)) add('error', `sources[${i}].covers[${j}]`, `source "${s.id}" covers unknown entity ${JSON.stringify(id)}`); }));
  if (ds.meta && ds.meta.incidentWindow != null) { const w = ds.meta.incidentWindow, a = Array.isArray(w) && w.length === 2 ? [time(w[0]), time(w[1])] : null;
    if (!a || a[0] === undefined || a[1] === undefined || !(a[0] < a[1])) add('error', 'meta.incidentWindow', 'meta.incidentWindow is [start, end], two times with start before end'); }
  else if ((ds.entities || []).some((e) => (e.claims || []).length)) add('info', 'meta.incidentWindow', 'no incident window is stated, so it is assumed from the earliest and latest claimed evidence; state it, because "no evidence" depends on it');
  // A hypothesis whose direct support all comes from data someone else supplied and nobody checked.
  const srcById = new Map((ds.sources || []).map((s) => [s.id, s]));
  (ds.hypotheses || []).forEach((h, i) => {
    let direct = 0, weak = 0;
    for (const c of h.claims || []) {
      const e = events.get(c.event); if (!e || c.stance === 'contradict' || !(c.weight >= 3) || e.observed === false) continue;
      const src = srcById.get(e.source) || {}; direct++;
      if ((e.supplied ?? src.supplied) && !(e.verified ?? src.verified)) weak++;
    }
    if (direct && weak === direct) add('warn', `hypotheses[${i}]`, `all ${direct} of ${h.id}'s direct claims rest on supplied data that has not been verified`);
  });
  return out;
}
