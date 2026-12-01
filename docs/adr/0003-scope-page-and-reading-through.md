# ADR 0003: One page shape at every scope, drilling as a stack, and reading through

- **Status:** Accepted. Decisions 1 to 6 and 10 are implemented in release 0.5.0; decisions 7 to 9 (the guarantees, read-through and progress) in release 0.6.0.
- **Date:** 2026-12-01
- **Decided by:** Mehmet Yilmaz (cablepull)
- **Depends on:** [ADR 0002](0002-scopes-and-asset-assessment.md)

## Context

With three scopes and hundreds of assets, the reader needs to know where they are, why they are
seeing what they see, and what to look at next, and needs to be able to read everything relevant
to a question without hunting for it on the graph.

## Decision

1. **Every scope has the same page, in the same order:**
   1. the question and the current answer;
   2. standing: counts by tier for and against, independent sources, anything unverified;
   3. the story: a walkthrough of the evidence in time order, ending with what is not explained;
   4. what is inside: the scopes one level down with their statuses (for an asset, its events);
   5. what is open: gaps that limit the answer, and evidence that would change it.
2. **An event is the bottom of the tree.** Its details panel is the last drill.
3. **Drilling is a stack.** Anything that names a narrower scope is a link. Going down opens that
   scope at the step sharing the evidence the reader came from. Going back restores the step,
   window and selection exactly. A breadcrumb shows the stack and replaces the hypothesis
   selector.
4. **The timeline follows the reader.** The lens is the scope being read.
5. **The view states its cause.** The count line names what filtered the view, and each visible
   event can say which rule kept it.
6. **Stories at the case scope:** the investigation as written is the case story when it exists;
   generated hypothesis walkthroughs sit beside it. Group and asset stories are always generated.
7. **Coverage guarantees:**
   - every claim at a scope appears in that scope's story;
   - a parent summarises a child in one line and links to it; detail lives in one place;
   - a child that is disputed, not assessable, or holds a linchpin is always named in its
     parent's story.
8. **Read through:** Next at the end of a scope's story continues into its children, depth first.
   It visits only children that have evidence or an unresolved status, and summarises the rest as
   a count.
9. **Progress** ("14 of 52 read") is kept per scope, in the page, like the 0.3 "new" marks.
10. **The view is a small saveable description:** scope, lens, thresholds, hide setting. The same
    case and the same view always produce the same page and the same export.

## Alternatives considered

- **A separate view per need** (roster, overview, work queue, coverage map, environment map).
  Rejected as the organising idea: each is a part of the scope page at some scope. The coverage
  map and ordering lanes by "compromised since" remain as ways to draw the timeline.
- **Tabs per scope.** Rejected: the reader loses the path they took.
- **Building every story at load.** Rejected at 300 assets.

## Consequences

- One thing to learn. The cost is that the side panel becomes something the reader navigates,
  which is a larger change to the interface than anything so far. The page and breadcrumb are to
  be shown on an example case and judged before the rest of 0.5 is built.
- The guarantees are testable: for every scope, the set of claims equals the set cited by its story.
- Progress is per browser tab until several analysts on one case are supported.

## Deferred

Pinned lanes, a minimap, saved named views in the dataset, a separate work-queue panel.

## Diagrams

```mermaid
stateDiagram-v2
  [*] --> Case
  Case --> Group: open a group
  Case --> Asset: open an asset named in the story
  Group --> Asset: open an asset
  Asset --> Event: open an event
  Event --> Asset: back
  Asset --> Group: back
  Asset --> Case: back
  Group --> Case: back
  note right of Asset
    Each move down pushes the place left behind.
    Back pops it and restores step, window
    and selection.
  end note
```

```mermaid
sequenceDiagram
  actor Reader
  participant P as Scope page
  participant T as Timeline
  participant W as Story generator
  participant R as Renderer
  Reader->>P: click "ws7" in a case step
  P->>T: pushScope(asset ws7), remembering step, window, selection
  T->>W: story for ws7 (generated now, then cached)
  W-->>T: steps from ws7's claims
  T->>T: land on the step sharing the evidence the reader came from
  T->>T: lens = ws7, relevant set, mask
  T-->>P: emit "scope"
  T-->>R: emit "scope"
  P->>P: question and answer, standing, story, events, what is open
  R->>R: draw only what bears on ws7, breadcrumb Case > Finance > ws7
  Reader->>P: Back
  P->>T: popScope()
  T->>T: restore step, window, selection, lens
```

```mermaid
flowchart TD
  A[Next at the last step of a scope] --> B{Children with evidence or an unresolved status?}
  B -- yes --> C[Open the first such child at its first step]
  B -- no --> D{Siblings left?}
  C --> E[Read its story]
  E --> A
  D -- yes --> F[Open the next sibling]
  F --> E
  D -- no --> G{At the case scope?}
  G -- no --> H[Return to the parent, after the line that named this child]
  H --> A
  G -- yes --> I[End. Show what was skipped as a count, and progress]
```

## Implementation notes (0.5.0)

- The scope page sits at the top of the information panel, above the walkthrough. At group and
  asset scope the case-wide sections (clusters, gap list, collection plan, hypothesis cards,
  checks) are hidden so the page reads as one scope.
- Clicking a lane's label opens that asset. From an event, "Bears on these assets" links to each.
- Going back does not restore the lane grouping if a step changed it.
- The count line names the lens; per-event "why am I seeing this" is in the CSV (`why_included`)
  and not yet on the graph.

## Implementation notes (0.6.0)

- **Reading order** defaults to earliest compromise first, with worst status first as a switch
  (decided 2026-12-01). The order is: the case's story, each group with its assets, then assets
  in no group.
- **Guarantee 7a** (every claim in its scope's story) is tested for every asset and group lens.
- **Guarantee 7b** is met for groups by a generated step naming each member in one line, with
  links. At the case scope the written investigation is not altered; the scope page lists the
  groups instead.
- **Guarantee 7c** is met by a "Needs attention" list on the case and group pages: assets that
  are disputed, not assessable, or hold a linchpin. It is a list on the page, not a sentence in
  the story.
- **Skipped assets** are those with no claims that were watched; they are counted, not listed in
  the reading order.
- **Progress** is kept in the page and lost on reload.
- **Fixed on the way:** going back restores the lane grouping; a source counts as watching an
  asset only if it saw it inside the incident window, or both before and after it.
