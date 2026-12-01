// CSV export of the current view (ADR 0004). One file, one row per record, `record_type` first.
// A pure function of the timeline and its view: it runs the same in a browser and under Node.
import { FLAG } from '../core/store.js';
import { tier, corroboration, originOf } from '../analysis/standing.js';
import { VERSION } from '../version.js';

export const CSV_SCHEMA = 'tempora-csv/1';
export const CSV_COLUMNS = ['record_type', 'id', 'why_included', 'entity', 'entity_name', 'source', 'source_name', 'origin', 'supplied',
  'verified', 'label', 'kind', 'severity', 'observed', 'confidence', 'time_recorded_start', 'time_recorded_end',
  'time_corrected_start', 'time_corrected_end', 'time_final_start', 'time_final_end', 'clock_offset_us',
  'unanchored', 'contradicted', 'corroboration', 'corroborating_sources', 'lens', 'lens_stance', 'lens_tier',
  'lens_note', 'basis', 'derived_from', 'would_confirm', 'artifact', 'sha256', 'raw', 'note', 'learned_at', 'from', 'to',
  'link_type', 'scope', 'stance', 'weight', 'tier', 'cause', 'reason', 'gap_kind', 'setting', 'value'];

// ISO 8601 UTC with microseconds, straight from the number: nothing is localised or rounded.
export function isoMicros(us) {
  if (us == null || !Number.isFinite(us)) return '';
  const whole = Math.floor(us / 1e6), frac = Math.round(us - whole * 1e6);
  return new Date(whole * 1000).toISOString().slice(0, 19) + '.' + String(frac).padStart(6, '0') + 'Z';
}

// A spreadsheet runs a cell that starts with one of these as a formula. Log lines and
// attacker-controlled strings end up here, so such cells are made inert.
export function cell(v) {
  if (v == null) return '';
  let s = typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/**
 * @param {import('../core/timeline.js').Timeline} tl
 * @param {{now?: number, version?: string}} opts
 * @returns {string} CSV text: byte-order mark, CRLF line ends, RFC 4180 quoting
 */
export function exportCSV(tl, opts = {}) {
  const s = tl.store, rows = [], col = new Map(CSV_COLUMNS.map((c, k) => [c, k]));
  const push = (o) => { const r = new Array(CSV_COLUMNS.length).fill(''); for (const k in o) { if (!col.has(k)) throw new Error(`tempora: no CSV column "${k}"`); r[col.get(k)] = cell(o[k]); } rows.push(r.join(',')); };
  const lens = tl.lens(), rel = tl.relevantSet(), mask = tl.mask, f = tl.focus();
  const st = tl.view.step >= 0 ? tl.steps()[tl.view.step] : null, cited = new Set(tl.cited());
  const included = []; for (let i = 0; i < s.n; i++) if (!mask || mask[i]) included.push(i);
  included.sort((a, b) => s.tMin[a] - s.tMin[b] || a - b);
  const inSet = new Set(included), q = tl.view.quiet, id = (i) => s.rows[i].id ?? `#${i}`;

  const setting = (k, v) => push({ record_type: 'view', setting: k, value: v });
  setting('schema', CSV_SCHEMA); setting('library', 'tempora ' + (opts.version || VERSION));
  setting('case', s.meta.title || ''); setting('exported_at', isoMicros(opts.now ?? Date.now() * 1000));
  setting('scope', tl.scopePath().map((x) => x.label).join(' > '));
  setting('lens', lens ? `${lens.id}: ${lens.name}` : 'none'); setting('lens_chosen_by_hand', !!tl.view.lensPinned);
  setting('walkthrough', tl.story().name); setting('step', st ? st.title : 'none');
  setting('hide_not_relevant', !!q.hide); setting('hiding_now', !!rel);
  setting('minimum_strength', q.minTier); setting('minimum_sources', q.minSources); setting('hide_undistinguishing', !!q.undistinguishing);
  setting('tier_threshold_correlated', tl.tiers.correlated); setting('tier_threshold_direct', tl.tiers.direct);
  setting('clock_correction', !!s.applySkew); setting('known_as_of', tl.filter.asOf === Infinity ? '' : isoMicros(tl.filter.asOf));
  setting('minimum_severity', tl.filter.minSev); setting('text_filter', tl.filter.text); setting('hide_inferred', !!tl.filter.hideInferred);
  setting('events_exported', included.length); setting('events_in_case', s.n);
  { const sc0 = tl.scopes(); if (sc0.lenses.size) { const w = sc0.assess.values().next().value.window; setting('incident_window', `${isoMicros(w.t0)} to ${isoMicros(w.t1)}${w.assumed ? ' (assumed)' : ''}`); } }
  setting('scope_of_export', 'every event the view holds as relevant, over the whole case, not only the time window on screen');

  const why = (i) => {
    const c = lens && lens.byEvent.get(i), t = c ? tier(tl, c, i) : null, parts = [];
    if (t && t.tier) parts.push(`${c.stance === 'contradict' ? 'contradicts' : 'supports'} ${lens.id}, ${t.tier}`);
    if (s.flags[i] & FLAG.CONFLICT) parts.push('contradicted event, always kept');
    if (f.set.has(i) && f.origin !== 'step') parts.push(f.why.get(i));
    if (cited.has(i)) parts.push('cited by the current step');
    if (!parts.length) parts.push(rel ? 'kept by the view' : 'nothing is hidden');
    return parts.join('; ');
  };
  for (const i of included) {
    const r = s.rows[i], src = s.sources.items[s.source[i]], ent = s.entities.items[s.entity[i]], o = originOf(s, i), cb = corroboration(tl, i);
    const c = lens && lens.byEvent.get(i), t = c ? tier(tl, c, i) : null, un = !!(s.flags[i] & FLAG.UNANCHORED);
    push({ record_type: 'event', id: id(i), why_included: why(i), entity: ent.id, entity_name: ent.name || '', source: src.id, source_name: src.name || '',
      origin: o.label ?? '', supplied: o.supplied, verified: o.verified ? `${o.verified.by || ''}: ${o.verified.how || ''}` : '',
      label: r.label ?? '', kind: s.kinds.items[s.kind[i]].id, severity: s.sev[i], observed: !(s.flags[i] & FLAG.INFERRED), confidence: +s.conf[i].toFixed(4),
      time_recorded_start: un ? '' : isoMicros(s.rawMin[i]), time_recorded_end: un ? '' : isoMicros(s.rawMax[i]),
      time_corrected_start: un ? '' : isoMicros(s.baseMin[i]), time_corrected_end: un ? '' : isoMicros(s.baseMax[i]),
      time_final_start: isoMicros(s.tMin[i]), time_final_end: isoMicros(s.tMax[i]), clock_offset_us: s.applySkew ? src.clock.offsetUs : 0,
      unanchored: un, contradicted: !!(s.flags[i] & FLAG.CONFLICT), corroboration: cb.n, corroborating_sources: cb.sources.join(' | '),
      lens: lens ? lens.id : '', lens_stance: c ? c.stance : '', lens_tier: t && t.tier ? t.tier : '', lens_note: c ? c.note ?? '' : '',
      basis: r.basis ?? '', derived_from: (r.derivedFrom || []).join(' | '),
      would_confirm: (r.wouldConfirm || []).map((w) => `${w.what}${w.where ? ' @ ' + w.where : ''} [${w.status || 'open'}]`).join(' | '),
      artifact: r.artifact ?? '', sha256: r.sha256 ?? '', raw: r.raw ?? '', note: r.note ?? '', learned_at: Number.isFinite(s.known[i]) ? isoMicros(s.known[i]) : '' });
  }
  // Gaps are always exported: an export that left them out would read as "nothing happened".
  for (const g of s.declaredGaps) { const src = s.sources.get(g.source) || {};
    push({ record_type: 'gap', why_included: 'evidence gap, always kept', source: g.source, source_name: src.name || '', entity: g.entity ?? '',
      time_final_start: isoMicros(g.t0), time_final_end: isoMicros(g.t1), cause: g.cause || 'unknown', reason: g.reason ?? '', gap_kind: 'declared' }); }
  for (const g of tl.gaps) if (g.kind === 'detected') { const ln = tl.pivot.lanes[g.lane];
    push({ record_type: 'gap', why_included: 'evidence gap, always kept', [tl.pivot.by === 'source' ? 'source' : 'entity']: tl.pivot.by === 'source' || tl.pivot.by === 'entity' ? ln.key : '',
      label: ln.label, time_final_start: isoMicros(g.t0), time_final_end: isoMicros(g.t1), cause: 'unknown', reason: g.reason ?? '', gap_kind: 'detected' }); }
  for (const e of s.edges) if (inSet.has(e.a) && inSet.has(e.b))
    push({ record_type: 'link', from: id(e.a), to: id(e.b), link_type: e.type, contradicted: !!e.violated, note: e.note ?? '', why_included: 'both ends exported' });
  for (const [a, b] of s.prov) if (inSet.has(a) && inSet.has(b))
    push({ record_type: 'link', from: id(a), to: id(b), link_type: 'provenance', why_included: 'both ends exported' });
  for (const h of tl.hyp) for (const [i, c] of h.byEvent) if (inSet.has(i)) { const t = tier(tl, c, i);
    push({ record_type: 'claim', id: id(i), scope: h.id, stance: c.stance, weight: c.weight ?? '', tier: t.tier ?? '', note: c.note ?? '', label: h.name, why_included: 'claim about an exported event' }); }

  // Assets (from 0.5): one row per entity when the case assesses its assets, and their claims.
  const sc = tl.scopes();
  if (sc.lenses.size) {
    const here = tl.scope(), only = lens && lens.kind === 'group' ? new Set(lens.members.map((a) => a.entity.id)) : here.kind === 'asset' ? new Set([here.id]) : null;
    for (const a of [...sc.assess.values()].sort((x, y) => y.rank - x.rank)) {
      if (only && !only.has(a.entity.id)) continue;
      push({ record_type: 'asset', id: a.entity.id, entity: a.entity.id, entity_name: a.entity.name || '', scope: a.entity.scope ?? '', label: a.label, tier: a.top[0] === 'none' ? '' : a.top[0],
        time_final_start: a.since == null ? '' : isoMicros(a.since), reason: a.text, corroboration: a.sources.length, corroborating_sources: a.sources.map((x) => x.name || x.id).join(' | '),
        why_included: only ? 'asset in the current scope' : 'every asset is listed' });
      for (const [i, c] of a.byEvent) if (inSet.has(i)) { const t = tier(tl, c, i);
        push({ record_type: 'claim', id: id(i), scope: 'asset:' + a.entity.id, stance: c.stance, weight: c.weight ?? '', tier: t.tier ?? '', note: c.note ?? '', label: `Is ${a.entity.name || a.entity.id} compromised?`, why_included: 'claim about an exported event' }); }
    }
  }
  return '\ufeff' + [CSV_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}
