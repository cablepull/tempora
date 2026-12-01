# ADR 0004: CSV export of the current view

- **Status:** Accepted. Events, gaps, links and claims are implemented in 0.4; asset rows follow with 0.5.
- **Date:** 2026-12-01
- **Decided by:** Mehmet Yilmaz (cablepull)

## Context

An analyst needs to take everything relevant to what they are looking at out of the page: into a
spreadsheet, a report appendix, another tool. A timeline shows several kinds of thing (events of
several sorts, gaps, links, claims), and a CSV has one set of columns. Other tools will come to
depend on the layout.

## Decision

1. **One file, one row per record,** with `record_type` as the first column and a fixed union of
   columns, blank where they do not apply. Types: `view`, `event`, `gap`, `link`, `claim`, and
   `asset` from 0.5.
2. **The export is the view.** It contains what the current view holds as relevant, over the
   whole scope and not only the time window on screen. With nothing hidden, that is every event.
3. **Gaps and contradicted events are always included.**
4. **`why_included` on every row** gives the rule that kept it.
5. **The first rows are of type `view`:** one setting per row (case title, lens, thresholds, hide
   setting, shown and total counts, library version, schema version, export time).
6. **It is reproducible offline.** The export is a function of the dataset and a view
   description. `exportCSV(timeline)` uses the current view; the same function runs under Node
   from the command line (`node bin/tempora-csv.mjs case.json view.json`) with no browser and no
   network.
7. **Three times per event, in separate columns:** as recorded, clock-corrected, and the final
   interval; plus the offset applied. ISO 8601 UTC with microseconds. Never localised.
8. **Claims are rows, not columns.** Each event row also carries the current lens's stance, tier
   and note, for convenience.
9. **Cells that a spreadsheet would run as a formula are neutralised:** a value beginning with
   `=`, `+`, `-`, `@`, tab or carriage return is prefixed with an apostrophe. Log lines and
   attacker-controlled strings end up in these files.
10. **RFC 4180 quoting, CRLF line ends, UTF-8 with a byte-order mark.**
11. **The schema is versioned** (`tempora-csv/1`). Columns are only ever added at the end within a
    version.

## Columns (schema 1)

`record_type, id, why_included, entity, entity_name, source, source_name, origin, supplied,
verified, label, kind, severity, observed, confidence, time_recorded_start, time_recorded_end,
time_corrected_start, time_corrected_end, time_final_start, time_final_end, clock_offset_us,
unanchored, contradicted, corroboration, corroborating_sources, lens, lens_stance, lens_tier,
lens_note, basis, derived_from, would_confirm, artifact, sha256, raw, note, learned_at, from, to,
link_type, scope, stance, weight, tier, cause, reason, gap_kind, setting, value`

## Alternatives considered

- **A file per type in a zip.** Rejected: tidier, but the files get separated, and it needs an
  archive writer in a library with no dependencies.
- **A column per hypothesis.** Rejected: the number of hypotheses and assets varies by case.
- **Default to the window on screen.** Rejected: "everything relevant to ws7" does not mean
  "the part I was zoomed into".
- **Comment lines for the view settings.** Rejected: not part of CSV; many parsers fail on them.

## Consequences

- One file opens anywhere and filters by type in one step. The price is many blank cells.
- A case with 100 thousand events and nothing hidden exports 100 thousand rows; that is intended.
- The raw record is exported. The file is case material, like the page.

## Diagram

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
