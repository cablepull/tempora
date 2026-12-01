# Architecture

```
src/
  core/        no DOM, no rendering
    time.js        µs-since-epoch float64, parse/format/ticks, always UTC
    store.js       columnar store (typed arrays), clock correction, pivots
    timeline.js    owns store + engine + view state; the only thing renderers and UI talk to
  engine/      interchangeable compute kernels behind one contract
    js-engine.js   reference implementation
    wasm-engine.js thin wrapper: copies columns into linear memory once, then passes pointers
  analysis/    pure functions over a Timeline
    coverage.js    declared gaps + hour-of-week silence detection
    hypotheses.js  support / contradiction / unaddressed key events
    narrative.js   lint for cited walkthroughs
    relevance.js   how a set of events bears on a hypothesis: support / contradict / not addressed
    walkthrough.js a generated walkthrough per hypothesis, from its claims
    replay.js      split a dataset into a starting case and append() patches
    validate.js    every dataset problem at once, with paths
  render/
    scene.js       (timeline, width) -> renderer-agnostic scene; per-lane level of detail
    canvas2d.js    draws a scene
    webgl3d.js     draws the same scene in 3D; one instanced-box program, one line program
    theme.js
  export/svg.js    deterministic static export
  ui/viewer.js     optional viewer built only on the public API
wasm/src/lib.rs    Rust kernels, no dependencies, stateless over caller-owned memory
```

Decisions that shape the library are recorded in [adr/](adr/README.md).

What happens when a reader acts (selection, steps, hypothesis lens, walkthrough switching, live
additions) is drawn in [INTERACTIONS.md](INTERACTIONS.md).

Dependency direction is one way: `core <- engine <- analysis <- render <- ui`. Nothing in `core`,
`engine` or `analysis` touches the DOM, so they run in Node, workers or other hosts.

## Time and uncertainty

Time is float64 microseconds since the epoch (integer-exact until 2255). Every event has three
intervals:

| Interval | Meaning |
|---|---|
| raw | what the source clock recorded; never modified |
| corrected | raw minus the source's clock offset, widened by clock uncertainty below and by uncertainty plus timestamp granularity above |
| final | corrected, then tightened by ordering constraints |

Unanchored events start as the whole dataset range and get their bounds from constraints.

## Constraints

Causal and "before" edges are difference constraints `t(b) - t(a) >= minGap` (optionally
`<= maxGap`). The solver propagates bounds to a fixed point.

Before solving, each constraint is checked against the corrected intervals. One that is contradicted
outright is evidence in itself, so both endpoints are flagged and the edge is excluded from
propagation. Without that quarantine a single forged timestamp drags every upstream event with it
(the first version of this library did exactly that; `test/core.test.js` now pins the behaviour).

## Engine contract

| Kernel | Purpose |
|---|---|
| `load` | stable sort by interval start; time-ordered copies of the hot columns |
| `setLanes`, `setMask` | fold lane, mask and wide flags into one effective-lane column; counting-sort a per-lane index |
| `aggregate` | counts, inferred counts and peak severity per lane and display bin |
| `query` | events overlapping the window in the lanes that are drawn individually |
| `pack` | greedy interval colouring into sub-rows per lane |
| `solve` | constraint propagation |

Both engines implement identical arithmetic, and `test/parity.test.js` asserts bit-identical output
on every scenario across random windows, masks and pivots.

## Optimisations, and why

1. **Columnar typed arrays.** No per-event objects on any hot path; text stays in the original rows
   and is read only for what is drawn or inspected.
2. **Radix sort (JS) and unstable pair sort (Rust)** that agree on tie order.
3. **Wide-interval partition.** A window scan must start at `t0 - longestDuration`. A few very long
   events (unanchored, multi-hour flows) would force full scans, so the longest 0.5 % are kept in a
   side list.
4. **Time-ordered column copies.** Window scans read memory sequentially instead of chasing the
   sort permutation.
5. **Base histogram.** Once a display bin spans four or more base bins (8192 over the whole range),
   a frame is resampled from a precomputed histogram, so zoomed-out cost depends on bins and lanes,
   not on events. Totals are exact; attribution to display bins is at base-bin resolution.
6. **Per-lane index.** Detail lanes are read by binary search within their own time-ordered row
   list, so the detail query costs what is drawn.
7. **Per-lane level of detail.** A lane shows individual events when it has at most 90 in view,
   otherwise density bins. Key, cited, selected and hypothesis-claimed events are always drawn
   individually, and bins take the colour of the highest severity inside them.
8. **Scratch buffers in WASM** are reused between frames; per-frame calls do not allocate in linear
   memory.

## What 3D is for

X is time, Z is lanes, Y is height. The third axis is used for three things only: causal links arc
over the floor instead of crossing every lane between their endpoints, density becomes a skyline,
and evidence gaps stand up as curtains. Text is drawn on a 2D overlay by projecting anchors.
