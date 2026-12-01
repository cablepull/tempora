# Interactions

How the parts of tempora talk to each other when a reader does something, as of 0.6. The diagrams
are Mermaid and render on GitHub. They describe the code as it is; when an interaction changes,
change its diagram in the same commit.

One rule explains most of what follows: **the Timeline is the only thing that holds state.** The
viewer and both renderers ask it questions and tell it what the reader did; they never talk to
each other, and they never keep a copy of the data.

## 1. The parts

```mermaid
classDiagram
  class Timeline {
    +store Store
    +data dataset copy
    +view t0 t1 pivot step story hypothesis lensPinned selected cluster trace
    +filter asOf minSev text hideInferred
    +hyp scored hypotheses
    +stories main plus one per hypothesis
    +gaps declared and detected
    +fresh ghosts changes
    +select(i)
    +selectCluster(id)
    +setTrace(on)
    +focus() set why edges prov
    +setHypothesis(id) pins the lens
    +followStory() unpins the lens
    +setStory(id) keeps the place
    +goStep(k)
    +leaveStep()
    +append(patch) change summary
    +notices() rings
    +acknowledge()
    +on(listener)
  }
  class Store {
    columnar typed arrays
    rows eventIds edges
    restsOn supports clusters
    rebuildTimes()
    pivot(by)
  }
  class Engine {
    <<interface>>
    load() solve() aggregate() query() pack()
  }
  class JsEngine
  class WasmEngine
  class Analysis {
    validate(dataset)
    detectGaps(tl)
    evaluateHypotheses(store)
    lintNarrative(tl)
    relevance(tl, events, hypothesis)
    generateWalkthrough(tl, hypothesis)
    splitForReplay(dataset)
  }
  class Scene {
    buildScene(tl, size)
  }
  class Canvas2DRenderer
  class WebGL3DRenderer
  class Viewer {
    toolbar
    notice bar
    side panel
    pop-out details
  }
  Timeline *-- Store
  Timeline o-- Engine
  Engine <|.. JsEngine
  Engine <|.. WasmEngine
  Timeline ..> Analysis : calls on rebuild
  Scene ..> Timeline : reads
  Canvas2DRenderer ..> Scene
  WebGL3DRenderer ..> Scene
  Viewer ..> Timeline : commands and listens
  Viewer o-- Canvas2DRenderer
  Viewer o-- WebGL3DRenderer
```

## 2. Selecting an event

Selection changes the focus set. Nothing is computed until someone asks for it, and it is
computed once per change.

```mermaid
sequenceDiagram
  actor Reader
  participant V as Viewer
  participant T as Timeline
  participant R as Renderer (2D or 3D)
  Reader->>V: click on the stage
  V->>R: pick(x, y)
  R-->>V: hit (event index) or nothing
  V->>T: select(i)
  T-->>V: emit "select"
  T-->>R: emit "select"
  V->>T: focus()
  Note over T: selected event, direct links,<br/>provenance, and the whole chain<br/>when Trace chain is on
  T-->>V: set, why, edges, prov
  V->>V: render side panel and pop-out:<br/>related events with reasons,<br/>count of what is not related
  R->>T: focus() inside buildScene
  R->>R: glow the set and its links,<br/>dim everything else
```

## 3. Stepping through a walkthrough

A step may set the as-of time, the lanes, the view mode and a hypothesis. The hypothesis is
applied only while the reader has not chosen one themselves.

```mermaid
sequenceDiagram
  actor Reader
  participant V as Viewer
  participant T as Timeline
  participant E as Engine
  participant R as Renderer
  Reader->>V: Next (button or right arrow)
  V->>T: goStep(k + 1)
  alt lens not pinned and the step names a hypothesis
    T->>T: view.hypothesis = step.hypothesis
  else lens pinned by the reader
    T->>T: keep the reader's hypothesis
  end
  opt step.pivot is a known value and differs
    T->>E: setLanes(...)
    T->>T: detectGaps
  end
  T->>T: clear selection and cluster
  T->>E: setMask(as-of filter)
  T-->>V: emit "step"
  T-->>R: emit "step"
  V->>V: sync toolbar, switch 2D or 3D if the step asks
  V->>T: setView(...) animated to step.window
  V->>T: cited(), relevance(cited, lens)
  V->>V: step text, lens summary, cited events with stance,<br/>what the step leaves out, relevance strip
```

## 4. Changing hypothesis in the middle of a step

The reader changes hypothesis to learn whether what they are looking at matters to it. So the
change answers that question and moves nothing.

```mermaid
sequenceDiagram
  actor Reader
  participant V as Viewer
  participant T as Timeline
  participant A as relevance
  participant R as Renderer
  Reader->>V: choose H2 (toolbar or hypothesis card)
  V->>T: setHypothesis("H2")
  Note over T: lensPinned = true while in a step.<br/>View, step, story and selection do not change.
  T-->>V: emit "hypothesis"
  T-->>R: emit "hypothesis"
  V->>A: relevance(tl, cited, "H2")
  A-->>V: support, contradict, silent, state
  V->>A: omitted(tl, "H2", step.window, cited)
  A-->>V: claimed events the step does not cite
  V->>A: stepStates(tl, steps, "H2")
  A-->>V: one state per step
  V->>V: "Of the N events cited here, a support it,<br/>b contradict it, c it does not address."<br/>"This step was written for H1." when it was.
  R->>R: three states on cited events:<br/>supports, contradicts,<br/>dashed ring for not addressed
  opt reader presses Next
    V->>T: goStep(k + 1)
    Note over T: H2 stays, because the lens is pinned
  end
  opt reader chooses "Follow the walkthrough instead"
    V->>T: followStory()
    Note over T: lensPinned = false,<br/>hypothesis = the step's own
  end
```

## 5. The lens and the story are separate controls

```mermaid
stateDiagram-v2
  [*] --> Exploring
  Exploring --> Following: goStep(k)
  Following --> Following: goStep(k) sets lens to the step's, setStory(id) lands on shared evidence
  Following --> Pinned: setHypothesis(id)
  Pinned --> Pinned: goStep(k) keeps the lens, setHypothesis(other) changes it
  Pinned --> Following: followStory()
  Pinned --> Following: setStory(id) sets lens to the story's
  Following --> Exploring: leaveStep()
  Pinned --> Exploring: leaveStep()
  note right of Exploring
    No step. Choosing a hypothesis
    here colours the whole timeline
    and pins nothing.
  end note
  note right of Pinned
    The reader chose the hypothesis.
    Steps no longer replace it.
  end note
```

## 6. Moving between walkthroughs

There is the investigation as written, and one generated walkthrough per hypothesis. Switching
keeps the reader's place by shared evidence.

```mermaid
sequenceDiagram
  actor Reader
  participant V as Viewer
  participant T as Timeline
  participant W as generateWalkthrough
  Note over T,W: On every rebuild: stories = [main, one per hypothesis].<br/>Each generated story groups the hypothesis's claims by cluster<br/>or closeness in time, and ends with what it cannot explain.
  T->>W: generateWalkthrough(tl, h) for each hypothesis
  W-->>T: steps with title, text, window, cites
  Reader->>V: "See how H2 argues this"
  V->>T: setStory("hyp:H2")
  T->>T: score each step of the target:<br/>most cited events shared with the current step,<br/>then nearest in time
  T->>T: view.story = "hyp:H2", lens = H2, unpinned
  T->>T: goStep(landing step)
  T-->>V: emit "step", returns the landing step
  V->>T: setView(...) animated to its window
  Reader->>V: "Return to the investigation at this point"
  V->>T: setStory("main")
  Note over T: same rule in reverse, and the lens stays on H2
```

## 7. A live system adds evidence

`append` is atomic and never moves the reader. What it returns is the same change summary the
viewer shows.

```mermaid
sequenceDiagram
  participant L as Live system
  participant T as Timeline
  participant S as Store
  participant E as Engine
  participant V as Viewer
  participant R as Renderer
  actor Reader
  L->>T: append(patch)
  T->>T: snapshot: intervals, contradictions, inferred set,<br/>ranking, gaps, step checks
  T->>T: merge the patch into a copy of the dataset<br/>(same id = revision, withdraw removes)
  T->>S: new Store(copy)
  alt the copy does not build
    S-->>T: throws
    T-->>L: error, nothing changed
  else it builds
    T->>T: swap store, validate, rebuild
    T->>E: solve, load, setLanes, setMask
    T->>T: keep the selection on the same event
    T->>T: mark new and revised events as fresh,<br/>remember the old interval of anything that moved
    T->>T: compare with the snapshot:<br/>conclusions that changed
    T-->>L: summary: added, revised, withdrawn, moved, conclusions
    T-->>V: emit "data"
    T-->>R: emit "data"
  end
  V->>T: notices()
  T-->>V: total, in view, connected to focus,<br/>on the lens hypothesis, conclusions, moved
  V->>V: notice bar, quiet to loud
  R->>R: corner marks on new events, dashed ghost at old positions,<br/>"+n new" per lane, "n new" arrows for what is off screen
  Reader->>V: click "2 connected to what you are looking at"
  V->>T: select(next) and setView(...) around it
  Reader->>V: Mark as seen
  V->>T: acknowledge()
  T-->>V: emit "data" (marks and change list cleared)
```

## 8. How loud a change is

```mermaid
flowchart TD
  A[append returns] --> B{Did a conclusion change?}
  B -- yes --> C[Line in the notice bar that stays until marked as seen:<br/>new contradiction, contradiction resolved, inferred event now observed,<br/>ranking changed, evidence inside a gap, new gap,<br/>confidence item obtained, step needs review, evidence withdrawn]
  B -- no --> D{Does new evidence bear on the lens hypothesis?}
  C --> D
  D -- yes --> E[Button: H2 +a for, +b against]
  D -- no --> F{Is it linked to the selection, cluster or current step?}
  E --> F
  F -- yes --> G[Button: n connected to what you are looking at]
  F -- no --> H{Is it in the window on screen?}
  G --> H
  H -- yes --> I[Corner marks on the event, +n new on its lane]
  H -- no --> J[Arrow at the edge of the stage: n new, click to go]
  I --> K[Counter: n new or revised]
  J --> K
```

The reader sets the threshold in the notice bar: "what I am looking at" (default) shows all of the
above; "everything" adds a button that frames all new evidence; "changed conclusions only" hides
the two buttons.

## 9. Choosing a hypothesis hides what it does not address

Hiding applies only when the reader chose the hypothesis by hand, or a step asks for it. The
choice stays set across steps. Decision and alternatives: [adr/0001](adr/0001-evidence-standing-and-quiet-mode.md).

```mermaid
sequenceDiagram
  actor Reader
  participant V as Viewer
  participant T as Timeline
  participant S as Standing and Relevance
  participant E as Engine
  participant R as Renderer
  Reader->>V: choose H2, with Hide on and minimum strength correlated
  V->>T: setHypothesis(H2)
  T->>T: relevantSet()
  T->>S: focus or relevance, tier, corroboration
  S-->>T: events that stay
  T->>T: add back contradictions, claims against, linchpins
  T->>T: applyFilter: mask = other filters AND relevant set
  T->>E: setMask(mask)
  T-->>V: emit "hypothesis"
  T-->>R: emit "hypothesis"
  V->>T: hidden()
  T-->>V: shown 38, total 119582
  V->>V: toolbar: "showing 38 of 119,582 events"
  R->>T: buildScene
  Note over R: gaps drawn on every lane that still has events,<br/>lanes with nothing left folded to a line,<br/>the time axis unchanged
  Reader->>V: select another event
  V->>T: select(i)
  T->>T: relevantSet() again, mask again
  T-->>R: emit "select"
```

```mermaid
flowchart TD
  A[relevantSet] --> B{Hide on, and a hypothesis chosen by hand or a step asking?}
  B -- no --> Z[Nothing is hidden]
  B -- yes --> C[Every event the hypothesis has a claim about, weight above 0]
  C --> D[Drop supporting claims below the minimum strength or minimum sources]
  D --> E{Hide what does not distinguish?}
  E -- yes --> F[Drop events every hypothesis scores alike]
  E -- no --> G[Always add back]
  F --> G
  G --> G1[contradicted events and their counterparts]
  G --> G2[claims against the hypothesis]
  G --> G3[linchpins]
  G --> G4[the selection and what it is linked to]
  G --> G5[events the current step cites]
  G1 --> N[Relevant set]
  G2 --> N
  G3 --> N
  G4 --> N
  G5 --> N
```

```mermaid
flowchart TD
  A[Claim on an event] --> B{Has a weight?}
  B -- no, or 0 --> C[Scores 0. No tier. Hidden in the quiet view]
  B -- yes --> D{Weight within 0 to 3?}
  D -- no --> E[validate warns. Clamp for display only]
  D -- yes --> F[score = weight x event confidence]
  E --> F
  F --> G{score >= tiers.direct?}
  G -- yes --> H[Direct: solid heavy ring]
  G -- no --> I{score >= tiers.correlated?}
  I -- yes --> J[Correlated: solid thin ring]
  I -- no --> K[Suspected: dotted ring]
  H --> L[Colour from stance: support or contradict]
  J --> L
  K --> L
  L --> M[Add xN when corroboration is 2 or more]
  M --> N[Add origin tab when supplied: hollow if unverified, filled if verified]
  N --> O[Add linchpin mark when the ranking depends on it]
```

## 10. Exporting the view

```mermaid
sequenceDiagram
  actor Analyst
  participant V as Viewer
  participant T as Timeline
  participant X as exportCSV
  Analyst->>V: View menu, Export CSV
  V->>T: viewState()
  T-->>V: lens, thresholds, hide setting
  V->>X: exportCSV(timeline)
  X->>T: relevantSet(), or every event when nothing is hidden
  X->>X: view rows, then events, gaps, links, claims
  X->>X: quote, neutralise formulas, add byte-order mark
  X-->>V: text
  V-->>Analyst: download case-title.csv
  Note over X: the same call under Node:<br/>dataset + view.json in, the same file out
```

## 11. Scopes: opening an asset and coming back

Decisions: [adr/0002](adr/0002-scopes-and-asset-assessment.md), [adr/0003](adr/0003-scope-page-and-reading-through.md).

```mermaid
sequenceDiagram
  actor Reader
  participant P as Scope page (viewer)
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

## 12. How an asset's status is decided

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

## 13. Reading through

Next at the end of a scope carries on into the next one. Order: the case, each group and its assets, then assets in no group; earliest compromise first unless the reader chooses worst first.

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

## 14. From dataset to pixels

Unchanged since 0.1 except for the stories and the fresh marks; kept here so the picture is whole.

```mermaid
flowchart LR
  D[dataset JSON] --> VAL[validate]
  VAL --> ST[Store: columns, edges, provenance, clusters]
  ST --> RT[rebuildTimes: raw to corrected intervals]
  RT --> Q[quarantine edges the clocks contradict]
  Q --> SOL[engine.solve: tighten intervals]
  SOL --> LD[engine.load: sort, base histogram, wide partition]
  LD --> HY[evaluateHypotheses]
  HY --> SR[stories: main plus generated]
  SR --> QV[relevant set: what the quiet view keeps]
  QV --> SR2[standing: tiers, corroboration, linchpins]
  SR2 --> FL[filter mask: as-of, severity, text, relevant set]
  FL --> PV[pivot to lanes, fold empty lanes, detectGaps]
  PV --> SC[buildScene: bins, marks, pins, links, gaps, focus, fresh]
  SC --> C2[Canvas 2D]
  SC --> G3[WebGL2 3D]
  SC --> SVG[SVG export]
```
