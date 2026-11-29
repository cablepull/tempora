# Dataset format

A dataset is a plain object (JSON-compatible). Times are ISO-8601 strings (microseconds kept),
`Date` objects, or numbers in microseconds since the epoch. `null` means "no timestamp".

```js
{
  meta: { title, blurb, defaultPivot },        // defaultPivot: entity | source | kind | group

  sources: [{
    id, name, kind,
    granularityUs,                       // timestamps truncated to this unit (0 = exact)
    clock: { offsetUs, uncertaintyUs, note },   // offset = source clock minus true time
    artifact                             // where this evidence lives
  }],

  entities: [{ id, name, type, group }], // group orders and colours lanes

  events: [{
    id,                                  // optional; needed to cite or link the event
    t,                                   // as recorded by the source clock, or null
    tMin, tMax,                          // instead of t, for events with duration
    entity, source, kind, label,
    sev,                                 // 0..5
    key,                                 // always drawn individually (default: sev >= 4)
    observed,                            // false = inferred
    confidence, basis,                   // for inferred events
    uncertaintyUs,                       // extra per-event uncertainty (human recollection)
    learnedAt,                           // when the investigation obtained it (as-of replay)
    artifact, sha256, raw, note          // provenance, shown in the inspector
  }],

  edges: [{
    from, to,
    type,                                // 'causal' | 'before' | 'correlated'
    minGapUs, maxGapUs, note             // causal and before are ordering constraints
  }],

  gaps: [{ source, entity, t0, t1, reason,      // declared absence of evidence
           cause }],                            // 'tamper' | 'outage' | 'retention' | 'offline' | 'not-collected' | 'rollback'

  hypotheses: [{
    id, name, summary,
    claims: [{ event, stance, weight, note }]   // stance: 'support' | 'contradict'
  }],

  narrative: { steps: [{
    title, text,
    window: [t0, t1],                    // true time, µs
    cites: [eventId],
    hypothesis,                          // hypothesis to show, or null
    asOf,                                // show only evidence known by this time
    view,                                // '2d' | '3d'
    pivot,                               // lanes for this step
    challenge                            // the step knowingly cites contradicting evidence
  }] }
}
```

The example generators in `examples/scenarios/` are written in true time and then record each event
the way its source would have (shifted by its clock error, truncated to its granularity), so the
library has to undo it.
