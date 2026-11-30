# Interactions

How the parts of tempora talk to each other when a reader does something, as of 0.3. The diagrams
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

## 9. From dataset to pixels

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
  SR --> PV[pivot to lanes, detectGaps]
  PV --> FL[filter mask: as-of, severity, text]
  FL --> SC[buildScene: bins, marks, pins, links, gaps, focus, fresh]
  SC --> C2[Canvas 2D]
  SC --> G3[WebGL2 3D]
  SC --> SVG[SVG export]
```
