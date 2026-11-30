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
    derivedFrom,                         // ids of the events this one rests on (provenance links)
    wouldConfirm,                        // [{ what, where, status }] evidence that would raise confidence;
                                         //   status: open | requested | obtained | unavailable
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
           cause }],                            // 'tamper' | 'outage' | 'retention' | 'offline' | 'not-collected' | 'rollback' | 'unknown'
                                                //   omitted = unknown; only an explicit 'tamper' is drawn as destroyed

  clusters: [{ id, name, events, note }],        // named sets of event ids, highlightable as a set

  hypotheses: [{
    id, name, summary,
    claims: [{ event, stance, weight, note }]   // stance: 'support' | 'contradict'
  }],

  narrative: { steps: [{
    title, text,
    window: [t0, t1],                    // true time; ISO strings or µs
    cites: [eventId],
    hypothesis,                          // hypothesis to show, or null
    asOf,                                // show only evidence known by this time
    view,                                // '2d' | '3d'
    pivot,                               // lanes for this step
    challenge                            // the step knowingly cites contradicting evidence
  }] }
}
```

## Adding to a live case

`timeline.append(patch)` takes the same shapes, plus two that only make sense for a change:

```js
timeline.append({
  sources, entities, events, edges, gaps, clusters, hypotheses, steps,   // as above
  claims:   [{ hypothesis, event, stance, weight, note }],               // one claim, added or replaced
  withdraw: { events: [eventId] }                                        // removes events with their links and claims
}, { now })                                                              // `now`: µs, default the current time
```

An event whose `id` already exists is a revision: its fields are merged over the old ones and it
gets `revisedAt`. New events get `learnedAt = now` unless they carry their own. The call is atomic.
It returns `{ at, added, addedIds, revised, withdrawn, moved, claims, conclusions }`, where
`moved` lists every event whose final interval changed (`{ id, from, to }`) and `conclusions` is a
list of `{ kind, message, events }` with `kind` one of `contradiction`, `resolved`, `confirmed`,
`obtained`, `ranking`, `gap`, `gap-evidence`, `step`, `withdrawn`.

`timeline.notices()` reports what is new since the reader last called `timeline.acknowledge()`:
`{ total, inView, connected, hypothesis, conclusions, moved }`.

## Walkthroughs and the hypothesis lens

`timeline.stories` holds the investigation as written (`id: 'main'`) and one generated walkthrough
per hypothesis (`id: 'hyp:<id>'`), built from that hypothesis's claims and ending with what it
cannot explain. `setStory(id)` switches and keeps the reader's place by shared evidence.
`setHypothesis(id)` during a step pins the reader's choice so later steps do not replace it;
`followStory()` hands it back. `relevance(timeline, eventIndices, hypothesisId)` returns which of
those events support the hypothesis, contradict it, or are not addressed by it.

Check a dataset before building with `validate(dataset)`: it returns every problem at once, each
with the path to the offending value. `Timeline.create` runs it too and keeps the result in
`timeline.issues`. A machine-readable version of this format is in `dataset.schema.json`, and a
compact guide written for language models is in `LLM-GUIDE.md`.

The example generators in `examples/scenarios/` are written in true time and then record each event
the way its source would have (shifted by its clock error, truncated to its granularity), so the
library has to undo it.
