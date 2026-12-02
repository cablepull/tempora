# Releases

Every feature tempora has released, by version, each version keyed to the commit that is that
release. A commit hash is the release: tags cannot be assumed to exist, and the CDN serves any
commit.

```
https://cdn.jsdelivr.net/gh/cablepull/tempora@<commit>/src/index.js
```

To see any release running, open `https://cablepull.github.io/tempora/examples/view.html?v=<version>`.
The machine-readable list is [`site/releases.json`](site/releases.json). Decisions behind the
features are in [`docs/adr/`](docs/adr/README.md). How to cut a release is in
[`docs/RELEASING.md`](docs/RELEASING.md).

| Version | Date | Commit | Licence | In one line |
|---|---|---|---|---|
| [0.6](#06-reading-through) | 2026-12-01 | [`59f6637`](https://github.com/cablepull/tempora/commit/59f6637f21cbbf7b07299a81937976ea64e1f6ae) (0.6.2) | PolyForm Noncommercial 1.0.0 | Read the whole case in order, scope by scope, with progress; lanes in order of compromise |
| [0.5](#05-scopes-and-assets) | 2026-12-01 | [`73b5a60`](https://github.com/cablepull/tempora/commit/73b5a60da363bcfbc4c2934d3d63b9872db601e2) | PolyForm Noncommercial 1.0.0 | Case, group and asset scopes; a computed compromise status for every asset; drill down and back |
| [0.4](#04-how-much-each-mark-deserves) | 2026-12-01 | [`55bdc76`](https://github.com/cablepull/tempora/commit/55bdc760bd6d5ecd3b53a0c51b06d7db845f41f7) (0.4.3) | PolyForm Noncommercial 1.0.0 | Evidence graded by strength, sources and origin; a view that hides what is not relevant; CSV export; a detachable panel |
| [0.3](#03-relevance) | 2026-11-30 | [`17fd5fa`](https://github.com/cablepull/tempora/commit/17fd5fac1fd41f64eba6774baeabdf31ec6ac6bd) | PolyForm Noncommercial 1.0.0 | A hypothesis lens, a walkthrough for every hypothesis, live additions |
| [0.2](#02-focus-and-provenance) | 2026-11-30 | [`2ebcc4e`](https://github.com/cablepull/tempora/commit/2ebcc4e546b6dee88779d2d3552546559e8b2810) | PolyForm Noncommercial 1.0.0 | Focus and provenance, a validator, clusters, built for language models |
| [0.1](#01-the-timeline) | 2026-11-28 | [`e87b497`](https://github.com/cablepull/tempora/commit/e87b4975014d5d2361740a458a6fda2e3865af53) | MIT | Uncertain time, clock correction, ordering constraints, evidence gaps, hypotheses, 2D and 3D |

Use the newest commit of a version unless you need to reproduce an older page exactly.

---

## 0.6: reading through

| Release | Commit | Date |
|---|---|---|
| 0.6.2 | `59f6637f21cbbf7b07299a81937976ea64e1f6ae` | 2026-12-01 |
| 0.6.1 | `ca4d85d36dd8a02cbd78f0af3bd060904cbd6d31` | 2026-12-01 |
| 0.6.0 | `531b52ac3822d0b62089606ca6c3c0bcc39c11eb` | 2026-12-01 |

Decision: [ADR 0003](docs/adr/0003-scope-page-and-reading-through.md).

- **Read through.** Next at the end of a scope's story carries on into the next scope: the
  case, then each group and its assets, then assets in no group. The button names where it goes.
  The arrow keys do the same, and Prev walks back. `readStep`, `reading`.
- **Reading order** is earliest compromise first, following the intrusion, or worst status
  first. `setReadOrder`.
- **Nothing relevant is left out.** Every claim at a scope appears in that scope's story, and a
  group's story names each of its assets in one line with a link. Assets with no evidence that
  were watched are skipped and counted.
- **Needs attention.** The case and group pages list assets that are disputed, not assessable,
  or hold evidence the leading explanation depends on.
- **Progress.** "14 of 52 read" per scope and for the case, with a mark on assets not read yet.
  `progress`.
- **Lanes in order of compromise** (`pivot: "spread"`): assets top to bottom in the order they
  were compromised, then those not assessable, then the rest.
- **What watched each asset.** A table of sources, gaps inside the incident window, and coverage.
- **Long asset lists** get a box to filter them by name or status.
- **Fixes:** going back from a scope restores the lane grouping. A source counts as watching an
  asset only if it saw it inside the incident window, or both before and after it. A scope with
  nothing recorded has a page and an empty walkthrough.

### 0.6.1 (`ca4d85d`)

- **Back and forward buttons in the case panel's header,** with the step count between them.
  They stay in reach however far the panel is scrolled, work when it is detached, and carry on
  into the next scope like Next does. Each says where it leads on hover.

### 0.6.2 (`59f6637`)

- **The narrative is pinned at the top of the case panel.** The step's title, text and Prev/Next
  stay in view while the scope page, the step's evidence and the details scroll beneath.
- **It cannot crowd out the rest.** It takes what it needs up to 40% of the panel; longer text
  scrolls inside it. The divider below it drags to change that ceiling (double-click to reset),
  and a click on the title folds it to one line. It never changes size on its own. On a short
  screen it starts folded.
- **The breadcrumb and Back are pinned with it.**
- **The order beneath** is the scope page, then a "This step" section with the hypothesis
  reading and cited events, then the selected event.

---

## 0.5: scopes and assets

Commit `73b5a60da363bcfbc4c2934d3d63b9872db601e2`, 2026-12-01. Decisions: [ADR 0002](docs/adr/0002-scopes-and-asset-assessment.md), [ADR 0003](docs/adr/0003-scope-page-and-reading-through.md).

- **Asset assessment.** "Is this asset compromised?" is asked of every entity. Evidence is
  written as claims on the entity (`entities[].claims`); the status is computed: confirmed,
  likely, suspected, disputed, cleared, no evidence, or not assessable.
- **"No evidence" needs coverage.** An asset with nothing against it is "no evidence" only if a
  source watched it for the whole incident window (`meta.incidentWindow`) with no gap. Otherwise
  it is "not assessable". Coverage is inferred from events or declared (`sources[].covers`).
- **"Compromised since"** per asset: the earliest supporting evidence at correlated or above.
- **Three scopes:** case, group (`entities[].scope`) and asset. A group reports its worst status
  and the count at each.
- **An asset or group is a lens.** The view hides what does not bear on it; tiers, tallies and
  export work as for a hypothesis. Its walkthrough is generated when first opened and ends with
  what limits the answer.
- **The scope page,** at the top of the information panel, with the same parts at every scope:
  the question and its answer, standing, what is inside, what is open, then the story.
- **Breadcrumb and drilling.** Opening a scope remembers the story, step, hypothesis, selection
  and time window; Back restores them exactly. Opening lands on the step that shares evidence
  with where the reader came from. `pushScope`, `popScope`, `setScope`, `scopePath`.
- **Ways in:** the scope page's lists, a click on a lane's label, and "Bears on these assets" on
  any event.
- **Status marks on lanes** when lanes are entities.
- **One index of claims by event** across hypotheses and assets (`store.claimsByEvent`).
- **CSV:** `asset` rows with status, since, coverage and reasoning; asset claims; the scope and
  the incident window in the `view` rows. The export narrows to the scope being read.
- **Live additions** accept asset claims and report status changes.
- **Validation** of asset claims, scopes, coverage and the incident window; `events[].bearsOn`
  is rejected with a pointer to the right place.

---

## 0.4: how much each mark deserves

Decisions: [ADR 0001](docs/adr/0001-evidence-standing-and-quiet-mode.md), [ADR 0004](docs/adr/0004-export-format.md).

| Release | Commit | Date |
|---|---|---|
| 0.4.3 | `55bdc760bd6d5ecd3b53a0c51b06d7db845f41f7` | 2026-12-01 |
| 0.4.2 | `88074bd86c9fad9b992cf67436211807bb547a76` | 2026-12-01 |
| 0.4.1 | `e154c8d37efd21839062199c646a0b664a9cb474` | 2026-12-01 |
| 0.4.0 | `5e856fd06b6e1c2bf4cc1c0e6948afea4050901f` | 2026-12-01 |

### 0.4.0 (`5e856fd`)

- **Tier.** Each claim is direct, correlated or suspected, from its weight (0 to 3) times the
  event's confidence, against thresholds the reader can move (`meta.tiers`, `setTiers`). Drawn
  as ring style in 2D, plate width in 3D, and in the SVG export.
- **Corroboration.** The number of independent sources behind an event, counted from
  `correlated` and provenance links, one hop. A source that only relays another (`feeds`) is not
  counted twice. Per hypothesis: counts by tier for and against (`tally`).
- **Origin.** A free-text `origin` label per source or event, `supplied: true` for data someone
  else provided, and `verified: { by, how }`. Supplied data carries a mark until verified. Lanes
  can be grouped by origin. A warning when a hypothesis's direct support is all unverified
  supplied data.
- **The quiet view.** Choosing a hypothesis by hand hides everything it makes no weighted claim
  about. Evidence gaps, contradicted events, evidence against it, linchpins, the selection with
  its links, and a step's citations always stay. Lanes with nothing left fold away. The toolbar
  always says how many events are shown.
- **View menu.** Hide what is not relevant (on by default), minimum strength, minimum
  independent sources, hide evidence that does not distinguish, tier thresholds, hide inferred,
  correct clocks. What the reader sets by hand stays set across steps. `Q` toggles hiding.
- **Linchpins.** Events without which the leading hypothesis changes, and whether the lead
  survives without the supplied data.
- **Evidence that does not distinguish.** Marked when the hypotheses that address an event score
  it alike.
- **CSV export.** The current view as one file: `view`, `event`, `gap`, `link` and `claim` rows;
  recorded, corrected and final times; cells that a spreadsheet would run as formulas made inert.
  From the View menu, from `exportCSV(timeline)`, and from `node bin/tempora-csv.mjs` with no
  browser.
- **Saveable view.** `viewState()` and `applyView()`: the same case and view give the same page
  and the same export.
- **Scoring change.** A claim with no weight scores 0 (it scored 1 before).
- **Steps** may ask for the hidden view with `quiet: "remove"`.
- **Live additions** report changes of standing and how many new events the view hides.
- **Validation:** relay loops, bad origin fields, weights outside 0 to 3, unweighted claims.

### 0.4.1 (`e154c8d`)

- **Detachable information panel.** Docked, its edge drags to widen it. Detached, it floats,
  moves by its header, resizes, and has text size controls. Never modal.
- **The gaps example uses every 0.4 feature:** a relayed source, supplied data (verified and
  not), a fourth hypothesis that makes one event a linchpin, evidence that does not distinguish,
  an unweighted claim, a step that asks for the hidden view. It also carries data the library
  does not read yet: asset claims, scopes and the incident window (ADR 0002).
- **The DFIR skill** is in the repository: [`skills/tempora-dfir-timeline`](skills/tempora-dfir-timeline/SKILL.md).

### 0.4.2 (`88074bd`)

- **A visible, ridged corner** to drag for resizing floating panels, and a grip on the docked
  panel's edge.

### 0.4.3 (`55bdc76`)

- **The corner moves when a panel pops out,** to show it can be dragged. With reduced motion set,
  it is outlined briefly instead.

---

## 0.3: relevance

Commit `17fd5fac1fd41f64eba6774baeabdf31ec6ac6bd`, 2026-11-30.

- **Live additions.** `timeline.append(patch)` adds, revises and withdraws evidence atomically
  and returns what changed: added, revised, withdrawn, moved, and the conclusions that changed
  (new contradiction, contradiction resolved, inferred event now observed, hypothesis ranking,
  evidence inside a gap, a step that needs review).
- **Live notices.** A notice bar with what is new, what is connected to the selection, what bears
  on the chosen hypothesis, and changed conclusions; corner marks on new events; counts per lane;
  arrows for new evidence off screen; a dashed outline where moved evidence used to be. The view
  never moves on its own. `notices()`, `acknowledge()`.
- **The hypothesis lens.** A hypothesis chosen by hand stays on while stepping. Each step says how
  many of its cited events support it, contradict it, or are not addressed, lists what the step
  left out, and says when it was written for another hypothesis. `relevance()`.
- **A walkthrough for every hypothesis,** generated from its claims and ending with what it cannot
  explain. Switching walkthroughs lands on the step sharing the most evidence. `setStory()`.
- **Relevance strip** across the steps, with "next step relevant to", and a table of cited events
  against every hypothesis.
- **Checks:** a step written for a hypothesis that cites nothing it claims; a hypothesis with two
  claims about one event.
- **`splitForReplay()`** and `&live=1` on the example pages, which feed a finished case in batches.
- **`docs/INTERACTIONS.md`:** sequence and state diagrams.

---

## 0.2: focus and provenance

Commit `2ebcc4e546b6dee88779d2d3552546559e8b2810`, 2026-11-30. The licence changed in this release
from MIT to PolyForm Noncommercial 1.0.0.

- **Selection glow.** The selected event, its connected events and the links between them glow,
  in 2D and 3D. Everything else is pushed back.
- **One focus set** from a selection, a cluster or a walkthrough step, with the reason each
  member belongs and a count of what is not related. `focus()`.
- **Chain tracing.** Follow a selection's whole causal chain, not only direct links.
- **Provenance links.** `derivedFrom` on events, drawn in their own colour, lit when either end
  is selected.
- **What would raise confidence.** `wouldConfirm` per event, and a case-wide collection plan.
- **Pop-out details.** A floating, draggable, resizable panel whose cause, effect, zoom and trace
  buttons work while the timeline stays usable.
- **Clusters.** Declared sets of events that highlight together.
- **Validator.** `validate(dataset)` reports every problem at once, with paths.
- **One-call setup.** `mount(target, dataset)` validates, builds and shows problems in a banner.
- **For language models:** `docs/LLM-GUIDE.md`, `llms.txt`, a JSON Schema, a minimal example and
  a page template.
- **More contrast:** brighter links and grid, dark halos behind links.
- **Fixes:** unknown `view` and `pivot` values are ignored and reported; a gap with no cause is
  shown as unknown, not as destroyed; step windows accept ISO strings.
- **A small fifth example,** `examples/minimal.json`, for learning the format.

---

## 0.1: the timeline

Commit `e87b4975014d5d2361740a458a6fda2e3865af53`, 2026-11-28. Released under the MIT licence,
which still applies to this commit.

- **Uncertain time.** Every event is an interval. Clock offset, clock uncertainty and timestamp
  granularity are modelled per source. Raw timestamps are never modified.
- **Events without timestamps,** known only by ordering, are bounded by a constraint solver.
- **Contradictions surface themselves.** A timestamp that violates an ordering constraint is
  flagged and kept out of the solver.
- **Evidence gaps.** Declared gaps, hatched and coloured by cause; silences nobody declared,
  detected from each lane's own daily and weekly rhythm.
- **Observed and inferred never look alike.** Inferred events are hollow and carry a basis.
- **Competing hypotheses** over the same evidence, with support, contradiction and the key events
  each fails to address.
- **Narrative as data.** Steps are saved views with citations, checked by a lint.
- **As-of replay.** Show only what the investigation knew at a given moment.
- **Semantic zoom** from months to microseconds, decided per lane; key events are never hidden by
  aggregation.
- **Two engines,** JavaScript and Rust/WebAssembly, tested to give identical results.
- **Two renderers,** Canvas 2D and WebGL2 3D, drawing from one scene.
- **SVG export** with event ids.
- **Zero dependencies.**
- **Four example cases:** an enterprise intrusion, a software supply-chain attack, an aviation
  occurrence, and a cloud breach told through its evidence gaps.

---

## Decided, not released

Nothing is decided and unreleased. Ideas and deferred work are listed in the notes.

What is deferred and what is known not to work well is in [`docs/NEXT.md`](docs/NEXT.md).

Copyright (c) 2026 Mehmet Yilmaz (cablepull).
