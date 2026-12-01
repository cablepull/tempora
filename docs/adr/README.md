# Architecture decision records

One file per decision that shapes the library and would be expensive to reverse. Each records
the context, what was decided, what was rejected and why, and what follows from it. A decision is
not edited after it is accepted; a later decision supersedes it and says so.

| No. | Decision | Status | Date |
|---|---|---|---|
| [0001](0001-evidence-standing-and-quiet-mode.md) | Evidence standing from scores and thresholds, and a quiet mode | Accepted; not yet implemented | 2026-12-01 |

Diagrams for a decision that has not been built yet live beside it (`0001-uml.md`). Once the code
exists, its diagrams move into [../INTERACTIONS.md](../INTERACTIONS.md), which describes the
library as it is.
