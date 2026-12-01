# tempora

**Project site and live examples: https://cablepull.github.io/tempora/**

A forensic timeline library. It graphs highly complex sequences of events and walks a reader
through a narrative about them, while keeping evidence and claims visibly apart.

- **Uncertainty-aware time.** Every event is an interval. Clock offsets, clock uncertainty and
  timestamp granularity are modelled per source; raw timestamps are never modified.
- **Events without timestamps.** An event known only by ordering ("after A, before B") is bounded
  by a constraint solver and drawn as what it is.
- **Contradictions surface themselves.** A timestamp that violates an ordering constraint (a
  timestomped file, a backdated commit, a wrong clock) is flagged and quarantined.
- **Absence is drawn.** Declared gaps are hatched and coloured by cause (destroyed, or lost to
  outage, retention, an offline device, or never collected). Silences nobody declared are detected
  from each lane's own daily and weekly rhythm.
- **Observed and inferred never look alike.** Inferred events are hollow and carry a basis instead
  of an artifact and hash.
- **Provenance you can see.** Inferred events link to the evidence they rest on; those links are
  drawn in their own colour and light up when the event is selected.
- **Related versus not.** Selecting an event, a cluster or a narrative step highlights that set
  with a glow and pushes everything else back; each related event says why it is related.
- **What would raise confidence**, recorded per event, and collected into a case-wide list.
- **Clusters**: named sets of events (phases, bursts, campaigns) that highlight as a unit.
- **A validator** that reports every problem in a dataset at once, with the path to each.
- **Competing hypotheses** over the same evidence, with support, contradiction and the key events
  each one fails to address.
- **Narrative as data.** Steps are saved views with citations. A lint checks every step: cited
  events exist, lie in the window, were known at the step's as-of time, and are not all inferred.
- **As-of replay.** Show only what the investigation knew at a given moment.
- **Semantic zoom from months to microseconds**, decided per lane; aggregation never hides a key
  event, and bins are coloured by the highest severity they contain.
- **Two engines, one contract.** A JavaScript reference engine and a Rust/WebAssembly engine
  (27 KB) that are tested to be bit-identical.
- **Two renderers, one scene.** Canvas 2D and WebGL2 3D draw from the same scene description.
- **Deterministic SVG export** with event ids, for reports.
- **Zero dependencies.**

## For language models

tempora is designed to be driven by code generators. [docs/LLM-GUIDE.md](docs/LLM-GUIDE.md) is a
single self-contained guide: the page template, every field and allowed value, what to do when
data is missing, and a complete example. [llms.txt](llms.txt) indexes it, and
[docs/dataset.schema.json](docs/dataset.schema.json) is the machine-readable schema. The library
is forgiving on input (ISO or numeric times, unknown display values ignored) and strict in its
report: one `mount` call lists every problem with the path to it.

A ready-made skill for incident response work is in [skills/tempora-dfir-timeline](skills/tempora-dfir-timeline/SKILL.md).

Every feature by version, keyed to its commit: [RELEASES.md](RELEASES.md).

## Run the examples

```
npm run serve        # then open http://localhost:8080/ (site) or /examples/dev.html (examples from source)
npm test             # 51 tests, including JS/WASM parity on every scenario
npm run bench        # engine benchmark
npm run build:wasm   # needs Rust with the wasm32-unknown-unknown target
```

Four fictional scenarios are generated in the browser from seeded generators:

| Scenario | Events | Span | What it exercises |
|---|---:|---|---|
| Enterprise intrusion (Halcyon Freight) | 120 k | 18 days | 21 sources, a firewall stamped 7 h off, a cleared log, a timestomped file, an undeclared log gap, the first hypothesis being wrong |
| Supply chain (libquill 4.2.0) | 82 k | 5 months | forged commit date, day-granularity evidence, poisoned CI cache, two wrong hypotheses with real support |
| Evidence gaps (Orrery Labs cloud breach) | 58 k | 9 days | 14 holes across 23 sources, four competing explanations, a linchpin, supplied and relayed data: destroyed, lost to operations, never collected, and two undeclared silences; what bridges each one |
| Aviation (Port Ansel runway incursion) | 51 k | 4 days down to 0.1 s | recorders with no shared clock, 8 Hz telemetry beside witness memory, three hypotheses that are all partly right |

All cases are contrived. Any similarity to real companies is coincidental. Similarities to actual
breaches and incidents are intended.

Each has a guided walkthrough (arrow keys), and each step tells you what to toggle. Try "Correct
clocks" off: the contradictions the raw timestamps produce are flagged immediately. The volume
selector multiplies background activity up to about 1.2 million events.

## Use

One call validates a dataset, builds the timeline, mounts the viewer and lists any problems:

```js
import { mount } from 'tempora';

const { timeline, problems } = await mount('#app', dataset);
```

Lower level, without the viewer:

```js
import { Timeline, validate } from 'tempora';
import { Canvas2DRenderer } from 'tempora/render/2d';

console.table(validate(dataset));          // every problem at once, with paths
const tl = await Timeline.create(dataset, { engine: 'js' });
new Canvas2DRenderer(canvas, tl);
tl.setView(t0, t1);            // microseconds since the epoch
tl.setPivot('source');         // entity | source | kind | group
tl.setClockOffset('fw', 7 * 3.6e9);
tl.select(tl.store.eventIds.get('e5'));
tl.setTrace(true);             // follow the whole causal chain from the selection
tl.focus();                    // { set, why, edges, prov }: what is related, and why
```

Live cases and hypotheses (0.3):

```js
const summary = tl.append({ events: [...], edges: [...], claims: [...] });   // atomic; never moves the reader
summary.conclusions;           // what changed: new contradiction, ranking, evidence inside a gap, ...
tl.notices();                  // new since acknowledge(): total, in view, connected to focus, on the hypothesis
tl.setHypothesis('H2');        // read the evidence through H2; stays on while stepping
tl.setStory('hyp:H2');         // the generated walkthrough for H2, landing on shared evidence
relevance(tl, tl.cited(), 'H2');   // { support, contradict, silent, state }
```

Standing, the quiet view and export (0.4):

```js
tl.setHypothesis('H1');        // chosen by hand: the view hides what H1 makes no claim about
tl.hidden();                   // { shown: 17, total: 119616, hiding: true }
tl.setQuiet({ minTier: 'correlated', minSources: 2 });
tally(tl, 'H1');               // counts by tier for and against, independent sources, unverified direct support
exportCSV(tl);                 // the view as CSV: events, gaps, links, claims
```

```
node bin/tempora-csv.mjs case.json view.json > case.csv     # the same export, no browser
```

Scopes and assets (0.5):

```js
tl.scopes().assess;                              // every entity: confirmed, likely, suspected, disputed, cleared, no-evidence, not-assessable
tl.pushScope({ kind: 'asset', id: 'bastion-1' });   // read the case through one asset; remembers where you were
tl.popScope();                                   // back to exactly that place
```

Reading through (0.6): `tl.readStep(1)` carries on from one scope into the next; `tl.progress()` says how much has been read.

How the parts interact is drawn in [docs/INTERACTIONS.md](docs/INTERACTIONS.md). Design decisions are recorded in [docs/adr/](docs/adr/README.md).

### From a CDN

No install is needed. Pin a commit hash or a release tag:

```js
const base = 'https://cdn.jsdelivr.net/gh/cablepull/tempora@531b52ac3822d0b62089606ca6c3c0bcc39c11eb/';
const { mount } = await import(base + 'src/index.js');
await mount('#app', dataset);
```

Details, caveats and the release procedure are in [docs/RELEASING.md](docs/RELEASING.md).

The dataset format is in [docs/DATA-MODEL.md](docs/DATA-MODEL.md); the module layout and the
optimisation choices are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Performance

Node 22, one core, median of 15 runs after warm-up, intrusion scenario at three volumes. "Full frame
scene" is everything a renderer needs for one frame at 1300 px: aggregation, detail query and row
packing.

| events | engine | index build | aggregate, full range | aggregate, 1% window | full frame scene |
|---:|---|---:|---:|---:|---:|
| 119,788 | js | 4.2 ms | 0.98 ms | 0.067 ms | 1.06 ms |
| 119,788 | wasm | 6.6 ms | 0.66 ms | 0.014 ms | 0.80 ms |
| 1,197,932 | js | 139.4 ms | 1.04 ms | 0.054 ms | 1.08 ms |
| 1,197,932 | wasm | 87.1 ms | 0.57 ms | 0.050 ms | 0.70 ms |
| 3,598,991 | js | 690.0 ms | 1.01 ms | 0.144 ms | 1.03 ms |
| 3,598,991 | wasm | 393.6 ms | 1.15 ms | 0.130 ms | 0.68 ms |

Frame cost does not grow with event count: zoomed-out frames are resampled from a precomputed
histogram, and detail lanes are read through a per-lane index. WASM is faster on most kernels but
not dramatically; its main value is predictable performance without JIT warm-up. Index build is
dominated by the sort and is similar in both.

## Status

Version 0.6. Not yet done: authored hypothesis walkthroughs, several analysts on one case, a single-file offline build, mip levels for the histogram (one fixed resolution today), GPU picking
in 3D (CPU projection today), touch gestures, a light theme switch in the viewer (the theme exists),
TypeScript declarations, and importers for common formats (Plaso, Timesketch, CloudTrail).

## License

Copyright (c) 2026 Mehmet Yilmaz.

tempora is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may
use, modify and share it for noncommercial purposes: personal study, research and hobby use, and
use by charitable, educational, public research, public safety, health, environmental and
government organisations.

Commercial use is not permitted under that licence. The copyright holder reserves the right to
license tempora separately for commercial use; to ask about a commercial licence, open an issue
at https://github.com/cablepull/tempora.

This is not an open source licence as the Open Source Initiative defines the term, because it
restricts commercial use.

Versions up to and including commit `e87b497` were published under the MIT licence, and copies of
those versions remain available under it.
