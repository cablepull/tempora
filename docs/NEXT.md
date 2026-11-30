# Notes for the next version

Working list. Items move to a changelog when done.

## Standing rule

Every feature must work in the offline export: one HTML file, library and data inlined, no
network. Known exceptions, which work offline as a snapshot only: live incident mode (needs a
feed) and multi-analyst notes (a page cannot save into its own file; editing offline means
exporting a new copy). Version 0.2 pages load from the CDN and do not yet meet this rule. Prerequisites not yet built: a single-file build, the WASM engine embedded
as text, and a compact compressed encoding for large datasets.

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
