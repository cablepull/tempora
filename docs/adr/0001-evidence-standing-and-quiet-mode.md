# ADR 0001: Evidence standing from scores and thresholds, and a quiet mode

- **Status:** Accepted; not yet implemented. Target release 0.4.
- **Date:** 2026-12-01
- **Decided by:** Mehmet Yilmaz (cablepull)
- **Diagrams:** [0001-uml.md](0001-uml.md)

## Context

In 0.3 a reader cannot tell how firmly anything on the timeline is held.

- A claim is `support` or `contradict`, with a free number for `weight` and a note. A hunch, a
  well-corroborated pattern and a record that proves the point all draw as the same ring.
- Something backed by ten independent systems looks the same as something backed by one.
- Data the client or user supplied is not distinguishable from evidence the investigator
  collected. A source's `kind` describes the instrument, not who supplied the data.
- Selecting something dims everything else but never removes it, so in a case of a hundred
  thousand events the ones that carry the argument stay buried.

The aim: a reader who did not do the analysis can see why a conclusion holds and how firmly,
without taking the analyst's word for it.

## Decision

1. **Tier comes from the existing claim weight, on a fixed scale of 1 to 3.** 3 is direct (the
   record itself shows what the hypothesis asserts), 2 is correlated (an independent source
   agrees, or it is hard to explain otherwise), 1 is suspected (it fits, and would fit a
   competing hypothesis about as well). Direction stays in `stance`. The tier shown is the weight
   multiplied by the event's confidence, compared with thresholds in `meta.tiers` (default
   `{ correlated: 1.5, direct: 2.5 }`), which the reader can move. A claim with no weight has no
   tier.
2. **Corroboration is computed, never authored,** and counted two ways. Per event: the number of
   independent source groups that agree with it, over `correlated` and `derivedFrom` links, one
   hop. Per hypothesis over any set of events: the number of claims at each tier in each
   direction, and the source groups behind them. A new optional `feeds` field on a source marks a
   relay, so a forwarder is not counted as a second witness.
3. **Corroboration never changes a tier.** It orders items within a tier and feeds thresholds.
4. **Origin is a separate label:** `collected`, `supplied`, `reported` or `derived`, on the
   source and overridable per event, with optional `suppliedBy` and `verified: { by, how }`. An
   absent origin is shown as not stated, not assumed to be collected.
5. **Quiet mode** has three levels: off, dim, remove. What counts as relevant is, in order: the
   focus set of a selection or cluster; the events a step cites; the events the lens hypothesis
   has a claim about; otherwise a severity threshold. Under a hypothesis it narrows by minimum
   tier and minimum corroboration.
6. **Quiet mode has rules that are not options.** Time is not compressed unless the reader asks,
   and then the axis shows a break. Evidence gaps, contradicted events and evidence against the
   lens hypothesis are never quieted. The number of hidden events is always stated, in the viewer
   and in exports.
7. **Two marks are computed from the same scores:** evidence that does not distinguish between
   hypotheses, and linchpins (events, or a whole origin, without which the leading hypothesis
   changes).
8. **Every addition to the dataset is optional.** A 0.3 dataset loads in 0.4 with no new errors
   or warnings and unchanged rankings.
9. **No engine change.** Quiet mode is a visibility mask, which both engines already accept.

## Alternatives considered

- **A deeper ACH matrix:** a five-step consistency scale, credibility multiplied by relevance,
  ranking by inconsistency, assumptions as items, deception checks. Rejected. It asks the author
  for much more per claim, replaces fields every 0.3 dataset uses, and the weight already present
  can carry what the reader needs to see.
- **An authored `grade` field on each claim** (direct, corroborating, circumstantial, suspected).
  Rejected in favour of thresholds on the weight: one number to maintain, not two that can
  disagree.
- **A scale of 0 to 1.** Rejected: it reads as a probability, and would sit beside the event's
  `confidence`, which is a different thing on the same range.
- **A scale of 1 to 5 or 1 to 10.** Rejected: the middle values have no test an author can apply,
  so thresholds would sort noise.
- **Folding corroboration into the tier,** so that enough correlated sources become direct.
  Rejected: many sources agreeing that something probably happened is not a record showing that
  it happened, and the reader should see which they have.
- **An authored corroboration count.** Rejected: it would drift from the links it summarises.
- **Deriving origin from source `kind`.** Rejected: a firewall log is `network` whether the
  investigator pulled it or the client emailed a copy.
- **Quiet as dimming only.** Rejected: dimmed marks still crowd the lanes and the density bars.
- **Compressing time by default when quiet.** Rejected: spacing is evidence. A compressed axis
  that is not announced misstates how far apart things happened.

## Consequences

**Good**

- Strength, amount and origin are visible separately, each from one source of truth.
- The author's extra work is small: apply the three tests when writing weights, state an origin
  per source, and link records of the same activity.
- A check becomes possible that matters outside the investigation: a hypothesis whose direct
  support rests entirely on unverified supplied data.
- 0.3 datasets and pages keep working.

**Costs and risks**

- The weight's meaning is now fixed. Weights in existing datasets were assigned without the
  tests and need re-grading; values outside 1 to 3 draw clamped, with a warning.
- One number still carries two ideas when multiplied by confidence. The details panel must say
  why a direct claim draws as correlated.
- Corroboration is only as good as the linking. An unlinked dataset reads ×1 everywhere.
- Movable thresholds let a reader make weak evidence look strong. Exports must print the
  thresholds in use.
- An event can carry many marks at once (selected, cited, new, tier, origin, linchpin). The
  drawing has to be judged on a real screen by a person.
- Quiet mode is a way to mislead if its rules are ever relaxed into options.
- Authored hypothesis walkthroughs, several analysts on one case, incremental `append` and the
  offline build each move back one release.

## Amendments

**2026-12-01, decided by Mehmet Yilmaz**

- **Corroboration never changes how a tier is drawn.** A correlated claim with many independent
  sources keeps the correlated ring; the count is shown beside it. This closes the first open
  question and confirms decision 3.
- **A claim with no weight scores 0.** It is a fact attached to a hypothesis that supports
  nothing: it has no tier, adds nothing to the score, and is removed in quiet mode at the
  `remove` level. This replaces the 0.3 behaviour, where a missing weight scored as 1, and it
  qualifies decision 8: a 0.3 dataset whose claims omit weights will rank differently in 0.4.
  `validate` reports each such claim as a note. None of the five example datasets is affected;
  every claim in them has a weight.

## Still open

- The default quiet level under a hypothesis lens: off or dim.
- Whether `reported` is worth separating from `supplied`, and how the supplier is identified.

Each of these is decided before the part of 0.4 it affects is built, and recorded above as an
amendment with its date.
