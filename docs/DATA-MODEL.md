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

## Standing: tier, corroboration, origin (0.4)

Three separate answers to "how much does this mark deserve", each from one place.

| Answer | From | Notes |
|---|---|---|
| Tier | `claims[].weight`, 0 to 3, times the event's `confidence` | `suspected` below `meta.tiers.correlated` (default 1.5), `correlated` below `meta.tiers.direct` (default 2.5), else `direct`. No weight or 0: no tier, scores 0 |
| Corroboration | computed | distinct source groups among the event, events joined to it by `correlated` edges, and its provenance links, one hop. Sources joined by `feeds` are one group |
| Origin | `sources[].origin` (label), `supplied` (true when someone else provided it), `verified: { by, how }` | an event may override its source. Absent origin is shown as "not stated" |

Computed from the same scores: whether an event distinguishes between the hypotheses that
address it (their signed scores differ by 1 or more), and linchpins (events, or all supplied
data together, without which the leading hypothesis changes).

API: `tier`, `corroboration`, `originOf`, `tally`, `distinguishes`, `linchpins`, `standingOf`
from `src/index.js`; `timeline.setTiers({ correlated, direct })` moves thresholds for the session.

## The quiet view and export (0.4)

`timeline.view.quiet` is `{ hide, minTier, minSources, undistinguishing }`, changed with
`timeline.setQuiet(patch)`. The view hides when `hide` is on (the default) and the reader chose
the hypothesis by hand (`setHypothesis(id)`), or the current step has `quiet: "remove"`. Kept:
events the hypothesis has a weighted claim about (supporting claims subject to the two minimums),
every claim against it, contradicted events, linchpins, the selection with what it is linked to,
and what the current step cites. Lanes with nothing left are folded. `timeline.hidden()` returns
`{ shown, total, hiding }`.

`timeline.viewState()` returns a small description of the view; `timeline.applyView(state)`
restores it. `exportCSV(timeline)` writes what the view holds as relevant over the whole case:
one row per record, `record_type` first (`view`, `event`, `gap`, `link`, `claim`). The format is
fixed in [adr/0004-export-format.md](adr/0004-export-format.md). Without a browser:

```
node bin/tempora-csv.mjs case.json view.json > case.csv
```

## Scopes and asset assessment (0.5)

Decisions: [adr/0002](adr/0002-scopes-and-asset-assessment.md), [adr/0003](adr/0003-scope-page-and-reading-through.md).

| Field | Meaning |
|---|---|
| `entities[].claims` | `[{ event, stance, weight, note }]`: evidence that the entity is (`support`) or is not (`contradict`) compromised |
| `entities[].scope` | the group the entity belongs to; separate from `group`, which orders lanes |
| `meta.incidentWindow` | `[start, end]`; assumed from the claimed evidence when absent |
| `sources[].covers` | entity ids the source watches even though it logged nothing for them |

`timeline.scopes()` returns `{ assess, lenses, groups }`. `assess` maps each entity index to
`{ status, label, since, for, against, coverage, sources, gaps, window, text }`, with `status` one
of `confirmed`, `disputed`, `likely`, `suspected`, `not-assessable`, `no-evidence`, `cleared`.
The rule compares the strongest tier on each side; `statusFrom(for, against, covered)` is the
whole of it.

An asset or a group is a lens like a hypothesis: `setHypothesis('asset:<id>')` or
`'group:<name>'`. `timeline.lens()` returns the current one. Their walkthroughs are generated when
first asked for (`storyById('hyp:asset:<id>')`).

Drilling: `pushScope({ kind: 'group' | 'asset', id })` remembers where the reader was, sets the
lens, and lands on the step sharing the evidence they came from. `popScope()` restores the story,
step, hypothesis, selection and time window exactly. `setScope(scope)` jumps along the path, and
`scopePath()` gives the breadcrumb. `store.claimsByEvent` maps an event to every hypothesis and
asset claim about it. `append` accepts `claims: [{ entity, event, stance, weight, note }]` and
reports status changes as conclusions of kind `asset`.

## Reading through (0.6)

`timeline.reading()` returns `{ items, skipped }`: the whole case in reading order, each item
`{ scope, story, step, label }`. `readStep(1)` and `readStep(-1)` move along it, crossing scopes
and keeping the breadcrumb. `setReadOrder('earliest' | 'worst')`. `progress(scope?)` returns
`{ read, total, skipped }`. `pivot: "spread"` orders entity lanes by when each was compromised.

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
