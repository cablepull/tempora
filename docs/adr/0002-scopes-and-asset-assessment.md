# ADR 0002: Scopes, and asset assessment as one built-in question

- **Status:** Accepted. Implemented in release 0.5.0, with the notes at the end.
- **Date:** 2026-12-01
- **Decided by:** Mehmet Yilmaz (cablepull)
- **Depends on:** [ADR 0001](0001-evidence-standing-and-quiet-mode.md) (tiers, origin, gaps)

## Context

In a DFIR case every asset needs its own answer to "is it compromised?", reached by weighing
evidence for and against. Modelled as hypotheses, a case with 300 assets would have 600 or more,
each with a card, a selector entry and a generated walkthrough. Neither the interface nor the
author survives that. At the same time the answer most likely to be wrong is "not compromised":
an asset with no evidence against it may simply be one nobody could see.

## Decision

1. **Three scopes: case, group, asset.** The case scope asks what happened and is answered by
   hypotheses, as today. The group scope covers a set of entities (a segment, a business unit, a
   site). The asset scope is one entity.
2. **Asset assessment is one built-in question, not a set of hypotheses.** "Is this asset
   compromised?" is asked of every entity. The author writes only evidence.
3. **Asset claims are written on the entity,** in the same shape as hypothesis claims:
   `entities[].claims: [{ event, stance, weight, note }]`. `stance` is toward "compromised". The
   same 0 to 3 scale and tiers apply. A claim written anywhere else is a validation error.
4. **Claims are indexed both ways at load:** entity to claims, and event to every hypothesis and
   asset claim about it. Either lookup is constant time.
5. **Status is computed** from the strongest tier on each side:

   | Strongest for | Strongest against | Status |
   |---|---|---|
   | Direct | Direct | Disputed |
   | Direct | Correlated, suspected or none | Confirmed |
   | Correlated | Direct | Disputed |
   | Correlated | Correlated | Disputed |
   | Correlated | Suspected or none | Likely |
   | Suspected | Direct | Cleared |
   | Suspected | Correlated, suspected or none | Suspected |
   | None | Direct | Cleared |
   | None | Correlated, suspected or none | No evidence, or not assessable |

   A tie at correlated or above is disputed; otherwise the stronger side wins; only direct
   evidence clears an asset. Whenever the losing side has anything, the status says so.
6. **"No evidence" requires coverage.** An asset with nothing for it is "no evidence" only if at
   least one source covers it for the whole incident window with no gap. Otherwise it is "not
   assessable". Coverage is inferred where the asset has events from a source, and may be declared
   (`sources[].covers: [entity ids]`).
7. **The incident window is metadata:** `meta.incidentWindow: [start, end]`. When absent it is
   taken from the earliest to the latest event any claim is about, and shown as assumed.
8. **"Compromised since"** is the earliest supporting event at correlated or above.
9. **Group membership is a separate optional field,** `entities[].scope`, so the existing `group`
   field keeps its job of ordering lanes. A group's status is the worst status among its members,
   with counts.
10. **An event may carry a hypothesis claim and an asset claim with different weights.** They
    answer different questions.
11. **Walkthroughs for groups and assets are generated on demand,** not when the case loads.
12. **Asset questions do not appear in the hypothesis selector or as cards.** They appear as a
    status mark on each lane and in the scope page ([ADR 0003](0003-scope-page-and-reading-through.md)).

## Alternatives considered

- **A pair of hypotheses per asset.** Rejected: the numbers above.
- **Claims on the event** (`events[].bearsOn`). Rejected: a second shape for the same idea. On
  the entity, an asset behaves like a hypothesis every entity has built in, and one code path
  scores, tiers and narrates both.
- **Claims allowed in both places.** Rejected: they would drift apart.
- **Two statuses, compromised or not.** Rejected: it cannot say "we could not see".
- **Reusing `group` for scope.** Rejected: every existing dataset uses it to order lanes by type.
- **General per-asset questions** ("data accessed?", "persistence present?"). Deferred. The data
  shape allows a second question later; the interface for it is not built.

## Consequences

- An asset nobody wrote a claim about costs nothing and still gets an honest status.
- The author's burden grows with the evidence, not with the number of assets.
- "Not assessable" will be common in real cases and will be uncomfortable to report. That is the
  point of it.
- Coverage inferred from events is approximate: a source that logged one event for an asset is
  taken to cover it throughout, outside its declared gaps.
- The status rule is a convention. It must be stated wherever a status is shown or exported.

## Deferred, and why

- **Linking scopes** ("H1 requires dc1 compromised"): valuable, a second feature.
- **Exposure by association** (hosts a compromised account touched): computable, easy to over-claim.
- **A scope above the case** (several incidents, a campaign): it changes what a dataset is.

## Diagrams

```mermaid
classDiagram
  class Meta {
    incidentWindow start end
  }
  class Entity {
    id
    group orders lanes
    scope group membership
    claims event stance weight note
  }
  class Source {
    covers entity ids
  }
  class Hypothesis {
    claims event stance weight note
  }
  class Event
  class Gap {
    source
    entity
    t0 t1
  }
  class AssetStatus {
    <<computed>>
    status
    since
    tally by tier
    coverage full partial none
  }
  class ClaimIndex {
    <<computed at load>>
    byScope scope to claims
    byEvent event to claims
  }
  Entity "1" *-- "many" AssetClaim : claims
  Hypothesis "1" *-- "many" HypothesisClaim : claims
  AssetClaim "many" --> "1" Event
  HypothesisClaim "many" --> "1" Event
  ClaimIndex ..> AssetClaim
  ClaimIndex ..> HypothesisClaim
  AssetStatus ..> Entity
  AssetStatus ..> Gap : coverage
  AssetStatus ..> Source : coverage
  AssetStatus ..> Meta : window
```

```mermaid
flowchart TD
  A[Entity] --> B[Strongest tier for, strongest tier against]
  B --> C{Any evidence for?}
  C -- no --> D{Direct evidence against?}
  D -- yes --> E[Cleared]
  D -- no --> F{A source covers it for the whole incident window, no gap?}
  F -- yes --> G[No evidence, with coverage]
  F -- no --> H[Not assessable]
  C -- yes --> I{Against is direct?}
  I -- yes --> J{For is suspected only?}
  J -- yes --> E
  J -- no --> K[Disputed]
  I -- no --> L{For and against both correlated?}
  L -- yes --> K
  L -- no --> M{Strongest for}
  M -- direct --> N[Confirmed]
  M -- correlated --> O[Likely]
  M -- suspected --> P[Suspected]
```

```mermaid
flowchart LR
  C[Case: what happened?] --> G1[Group: finance segment]
  C --> G2[Group: servers]
  C --> U[Entities with no scope]
  G1 --> A1[Asset ws7]
  G1 --> A2[Asset ws9]
  G2 --> A3[Asset dc1]
  A1 --> E1[Events and their details]
  A3 --> E2[Events and their details]
```

## Implementation notes (0.5.0)

- **Lenses.** An asset or group is addressed as `asset:<id>` or `group:<name>` and is shaped like
  a scored hypothesis, so hiding, tiers, tallies, walkthroughs and export use one code path.
- **Coverage** ignores inference sources, and counts a source as watching an entity when it has
  any event for it, at any time. A source that began logging an entity after the window still
  counts. Declaring `covers` does not fix that; it is a known approximation.
- **A group's lens** takes, for each event claimed by several members, the strongest claim.
- **Asset lanes show a status mark** only when lanes are entities and the case has asset claims.
- **Decision 12** holds for cards. The toolbar's hypothesis selector does show the asset or group
  being read, as one extra entry, so the reader can see and clear the lens.
