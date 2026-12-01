# ADR 0001: Evidence standing from scores and thresholds, and a quiet mode

- **Status:** Accepted. Implemented in release 0.4.0, with the amendments and notes below.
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

**2026-12-01 (second set), decided by Mehmet Yilmaz**

- **The scale is 0 to 3.** 0 means the event is attached to the hypothesis and supports nothing.
  A claim with weight 0, or none, is hidden in the quiet view whichever its stance, because it
  contradicts nothing either. This qualifies decision 6: only claims with a weight above 0 count
  as evidence against.
- **Origin is a free-text label, with one fixed flag.** `origin` is whatever the case needs
  ("VPN export from client IT"). `supplied: true` marks data that someone other than the
  investigator provided. `verified: { by, how }` is unchanged. The four fixed values in decision
  4 are withdrawn; an interview is a supplied source with its own label, and inferred events are
  already marked as inferred. The per-origin linchpin becomes "without the supplied data".
- **Display choices live in a View menu.** Its first item, "Hide what is not relevant", is on by
  default. The three-level control in decision 5 is replaced by this one setting plus the
  existing dimming.
- **Hiding applies when the reader chooses a hypothesis by hand.** A hypothesis set by a
  walkthrough step hides nothing unless the step asks (`quiet: "remove"`). Selecting an event or
  cluster dims the rest and never hides it; what a selection is linked to is always shown.
- **What the reader sets by hand stays set:** hypothesis, hide setting and thresholds persist
  across steps and scope changes until the reader changes them.
- **Live additions under a hidden view:** the notice bar says how many new events the current
  view hides.
- **Collapsing empty time** is deferred to a later release. It is not part of 0.4.
- **Export:** the view can be exported as CSV. Recorded in [ADR 0004](0004-export-format.md).

## Implementation notes (0.4.0)

Where the release differs from the text above, for reasons found while building:

- **"Does not distinguish"** compares the hypotheses that make a weighted claim about the event,
  and needs at least two. A hypothesis that says nothing about an event is not counted as
  scoring it zero, so an event two hypotheses score alike is marked even when a third is silent.
- **Folded lanes** are not drawn at all, so a declared gap on a lane with nothing left is not
  drawn either. Gaps on every lane that still shows an event are.
- **Not built:** the validation note for records of the same moment with no `correlated` link;
  collapsing empty time.
- **Linchpins** are tested on a constructed case. None of the example cases has one.

## Still open

Nothing. Later decisions about scopes and assets are in [ADR 0002](0002-scopes-and-asset-assessment.md)
and [ADR 0003](0003-scope-page-and-reading-through.md).
