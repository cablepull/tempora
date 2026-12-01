# Notes for the next version

Working list. Items move to a changelog when done.

## Standing rule

Every feature must work in the offline export: one HTML file, library and data inlined, no
network. Known exceptions, which work offline as a snapshot only: live incident mode (needs a
feed) and multi-analyst notes (a page cannot save into its own file; editing offline means
exporting a new copy). Version 0.3 pages load from the CDN and do not yet meet this rule. Prerequisites not yet built: a single-file build, the WASM engine embedded
as text, and a compact compressed encoding for large datasets.

## Done in 0.6: reading through

Listed feature by feature in [../RELEASES.md](../RELEASES.md). Decision: adr/0003.

### Known limits of 0.6

- Progress is kept in the page only and is lost on reload.
- Read-through and the asset lists have been tried on one case with 19 entities.
- At the case scope, the written investigation does not itself name the groups; the scope page
  lists them beside it.
- The coverage table is a table. A drawn coverage map, sources against time per asset, is not built.
- 3D shows no status marks and no reading aids beyond the shared panel.

## Done in 0.5: scopes and assets

Listed feature by feature in [../RELEASES.md](../RELEASES.md). Decisions: adr/0002, adr/0003.

### Known limits of 0.5

- Coverage counts a source as watching an entity if it ever logged an event for it, even outside
  the incident window.
- Going back from a scope does not restore the lane grouping when a step had changed it.
- The scope page has only been looked at in screenshots, on one example case with 18 entities.
  It has not been tried on hundreds of assets, where the lists will need paging or search.
- Only the gaps example has asset claims.
- An asset with no claims can be opened and shows its status and gaps, but has no story.
- "Why am I seeing this event" is in the CSV, not yet on the graph.
- 3D does not show lane status marks.

## Done in 0.4: how much each mark deserves, and a quiet view

Decisions: [adr/0001](adr/0001-evidence-standing-and-quiet-mode.md), [adr/0004](adr/0004-export-format.md).

- **Tier** from the claim weight (0 to 3) times confidence, against movable thresholds; drawn as
  ring style in 2D, plate width in 3D, and in the SVG export.
- **Corroboration** per event (independent source groups, one hop, relays merged by `feeds`) and
  per hypothesis (counts by tier, sources).
- **Origin** as a label with a `supplied` flag and `verified`; lanes can be grouped by it; a
  warning when a hypothesis's direct support is all unverified supplied data.
- **The View menu.** "Hide what is not relevant" is on by default and applies when the reader
  chooses a hypothesis by hand. Lanes with nothing left are folded. The count of what is shown
  is always in the toolbar. `Q` toggles it.
- **Linchpins and evidence that does not distinguish**, computed.
- **CSV export** of the view, from the menu, from code, and from the command line without a browser.
- **A claim with no weight scores 0.** Sticky choices: what the reader sets by hand stays set.

### Added in 0.4.1

- **The information panel detaches.** Docked, its left edge drags to make it wider. Detached, it
  floats over the timeline, moves by its header, resizes from its corner and has text size
  controls; double-click the header or press Dock to put it back. It is never modal.
- **The gaps example uses everything in 0.4:** a relayed source, client-supplied and
  provider-supplied data (one verified, two not), a fourth hypothesis that differs from the
  leader on one event, which makes that event a linchpin, evidence that does not distinguish, a
  claim with no weight, and a step that asks for the hidden view. It also carries the data 0.5
  will read: asset claims, scopes, the incident window, and an asset that was checked and cleared.
- **The DFIR skill is in the repository** under `skills/`.
- **0.4.2:** floating panels have a ridged corner to drag for resizing, and the docked panel's
  edge shows a grip.
- **0.4.3:** the corner nudges and glows twice when a panel pops out, so the movement shows it
  can be dragged. With reduced motion set, it is outlined briefly and does not move.

### Known limits of 0.4

- Three of the four large example cases have a clear leading hypothesis and show no linchpin.
  The gaps case has one since 0.4.1.
- Claim weights in the examples were not re-graded one by one against the three tests.
- Gap detection still runs on all events, so a detected silence is not affected by hiding. Good.
  But a declared gap on a folded lane is not drawn, since the lane is not.
- Collapsing empty time is not built. A hidden view over weeks shows a few marks far apart.
- The check for records of the same moment with no `correlated` link is not built.
- An event can carry many marks at once. This has only been looked at in screenshots.
- Detected gaps in the CSV are those of the current lane grouping.

## Done in 0.3: one idea of relevance, three uses

One computed answer to "what bears on what the reader cares about?" (`relevance`), used by the
lens, the hypothesis walkthroughs and the live notices, so they cannot disagree. The interactions
are drawn in `INTERACTIONS.md`.

- **`append` and the change summary.** Atomic; same id is a revision; `withdraw` removes. Returns
  added, revised, withdrawn, moved and the conclusions that changed. Replaying a case through
  `append` is tested to end in the same timeline as building it at once.
- **The hypothesis lens.** A hypothesis chosen by hand stays on while stepping. Each step says how
  many of its cited events support, contradict or are not addressed by it, lists each with the
  reason, lists what the step leaves out, and says when the step was written for another
  hypothesis. Three visual states on cited events. A relevance strip with "next step relevant
  to". A table of cited events against all hypotheses.
- **A generated walkthrough per hypothesis**, from its claims, grouped by cluster or closeness in
  time, ending with what it cannot explain. Labelled as generated. Switching walkthrough keeps
  the reader's place by shared evidence.
- **Live notices.** Counter; "new" corner marks; per-lane counts; arrows for what is off screen;
  dashed ghost at the old position of anything that moved; buttons for what is connected to the
  focus and what bears on the lens hypothesis; conclusion lines that stay until marked as seen;
  a threshold the reader sets. The view never moves on its own.
- **New checks:** a step written for a hypothesis that cites nothing it claims; a hypothesis with
  two claims about one event.
- **Examples:** claims enriched in all four cases; `&live=1` on the example pages feeds a case in
  batches.

### Known limits of 0.3

- `append` rebuilds the whole index: about 0.1 to 0.3 s per batch at 120 thousand events. Fine for
  batches every few seconds, not for a stream of single events. Batch on the sending side.
- "Since you last looked" is kept in the page only: it is per browser tab and is lost on reload.
- In an as-of step, new evidence learned after the step's time is hidden like any other; the
  counter still counts it.
- Generated walkthrough text is the claim notes joined together. It reads as a list, not prose.
- A new gap is reported; a declared gap being *removed* is not something `append` can express.
- Live behaviour has only been exercised with a synthetic feed (a finished case replayed).
- The 3D view marks new events but does not draw ghosts or off-screen arrows.

## The plan from here

Decisions are in [adr/](adr/README.md). This is the order, which can change.

All three planned releases (0.4, 0.5, 0.6) are out. Nothing further is decided; what follows is
deferred or only an idea.

### Deferred, not decided

- General per-asset questions beyond compromise.
- Linking scopes ("H1 requires dc1 compromised"); exposure by association.
- A scope above the case (several incidents, a campaign).
- Pinned lanes, a minimap, saved named views, a work-queue panel.
- Collapsing empty time in the hidden view.
- Authored hypothesis walkthroughs; several analysts on one case; incremental `append`.
- The offline build. Kept deferred on 2026-12-01: the library should stay as capable as it can
  be from a CDN alone first.

## Done in 0.2

- **Selection glow.** The selected event, its connected events and every link between them glow,
  in 2D and 3D.
- **More contrast.** Brighter links, grid and low-severity bars; every link has a dark halo so it
  stays legible over dense lanes and at wide zoom.
- **Related versus not related.** One focus set (selection, cluster or narrative step). Members
  are drawn at full strength; everything else is pushed back. The panel lists each related event
  with the reason, and says how much in view is not related.
- **Provenance is clear, and provenance lines pop.** `derivedFrom` on events; provenance links are
  drawn in their own colour and light up when either end is selected. The selected event states
  its source on the graph itself.
- **What would raise confidence**, stored per event (`wouldConfirm`), with a case-wide collection
  plan.
- **Pop-out details.** A floating, draggable, resizable panel that never blocks the timeline;
  cause, effect, zoom and trace buttons work from it.
- **Clustering, first form.** Declared clusters (`clusters`) that highlight as a set.
- **Dataset validator** (`validate`), reporting every problem at once with paths.
- **Bugs:** unknown `view`/`pivot` values are ignored and reported; a gap with no cause is neutral;
  an observed event with no timestamp is reported; step windows accept ISO strings.
- **Built for language models:** one-call `mount`, `docs/LLM-GUIDE.md`, `llms.txt`, a JSON Schema,
  a minimal example and a page template.
- **Licence:** PolyForm Noncommercial 1.0.0, Copyright (c) 2026 Mehmet Yilmaz.

## Requested, still open

- **Clustering, beyond declared sets.** Computed clusters (time bursts, causal components, shared
  indicator), and collapsing a cluster to a single summary mark.
- **Provenance to the evidence item itself.** Today provenance links run between events. A drawn
  link from an event to its source record or artifact is not there yet (the source is shown as
  text on the selected event and in the panel).
- **No release tag yet.** Only commit-pinned CDN URLs work.

## Ideas

- **Undated indicators panel.** A side list of entities that have no dated observation, so an IP
  or hash with no timestamp has an honest home that is not the timeline.
- **Clock calibration helper.** When correlated or causal pairs across two sources are consistently
  out of order by a similar amount, suggest the offset and show the evidence for it.
- **As-of scrubber.** A slider for knowledge time, so the reader can watch the picture change as
  evidence arrived, instead of only at the steps that set `asOf`.
- **Overview strip.** A thin always-visible summary of the whole case with gap and key-event
  markers and a draggable window, for orientation when zoomed in.
- **Report export.** The narrative as a static document: one SVG figure per step, the step text,
  and a table of cited events with source, artifact and hash.
- **Offline build.** A single-file bundle, and a mode that inlines the library into the case page
  so it opens without network access.
- **Importers.** Plaso/Timesketch CSV, CloudTrail, EVTX-as-JSON, each preserving the original
  record and timestamp.
- **ATT&CK tagging.** An optional technique id on events, usable as a lane pivot and a filter.

## Ideas for blue-team use

- **Detection overlay.** Mark each adversary event as alerted, logged but not alerted, or not
  visible to any sensor. Shows at a glance where the defence saw the intrusion and where it
  could have. The "logged but not alerted" set is a detection-engineering backlog.
- **Visibility matrix.** Entity by source by time: which hosts and accounts had which telemetry,
  and when. Complements gaps (a source that stopped) with coverage that was never there.
- **Milestones and response metrics.** Tag events as first access, first detection, containment,
  eradication, recovery; compute dwell time, time to detect and time to contain from them, with
  the uncertainty carried through instead of a single number.
- **Response actions as first-class events.** Defender actions (isolate, reset, block, patch) in
  their own lane, each with the adversary activity it was meant to stop. Flag adversary events
  that occur after a containment action that should have prevented them.
- **Scope and exposure list.** From the adversary-tagged events, derive the entities touched and
  the credentials exposed (accounts with sessions on a compromised host inside the window). That
  is the reset and re-image list, with the evidence for each entry.
- **Indicator export for hunting.** Every indicator with first seen, last seen, sources and
  confidence, as STIX or CSV, so the case feeds detection and retro-hunts directly.
- **Live incident mode.** Append events while an incident is running, and show what changed
  since a given time ("new since the 09:00 briefing"). Pairs with the as-of scrubber.
- **Shift handover and analyst notes.** Notes attached to events and time ranges, attributed and
  timestamped, plus a log of who changed what in the dataset.
- **Lessons learned, tied to evidence.** Each gap, each undetected event and each failed
  containment can carry a recommendation with an owner and status, so the after-action report is
  generated from the timeline and every recommendation cites what motivated it.
- **Redacted sharing.** Export with names, internal addresses and raw records masked
  consistently, with a sharing marking, for counsel, insurers, peers or an ISAC.
- **Exercise mode.** Replay a finished case with the future hidden, pausing at decision points
  to ask what to check next. Useful for tabletop exercises and for training analysts.
- **Case comparison.** Lay two incidents side by side, aligned on first access, to see repeated
  technique sequences and whether response times improved.

## Carried over from 0.1

- Histogram mip levels (one fixed resolution today).
- GPU picking in 3D (CPU projection today).
- Touch gestures.
- Light theme switch in the viewer (the theme exists).
- TypeScript declarations.
- Mouse and touch interaction has only been tested in a headless browser.
