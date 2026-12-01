# Architecture decision records

One file per decision that shapes the library and would be expensive to reverse. Each records
the context, what was decided, what was rejected and why, and what follows from it. A decision is
not edited after it is accepted; a later decision supersedes it and says so.

| No. | Decision | Status | Date |
|---|---|---|---|
| [0001](0001-evidence-standing-and-quiet-mode.md) | Evidence standing from scores and thresholds, and a quiet view | Accepted; release 0.4 | 2026-12-01 |
| [0002](0002-scopes-and-asset-assessment.md) | Scopes (case, group, asset), and asset assessment as one built-in question | Accepted; not yet implemented (0.5) | 2026-12-01 |
| [0003](0003-scope-page-and-reading-through.md) | One page shape at every scope, drilling as a stack, reading through | Accepted; not yet implemented (0.5, 0.6) | 2026-12-01 |
| [0004](0004-export-format.md) | CSV export of the current view | Accepted; release 0.4, asset rows in 0.5 | 2026-12-01 |

Diagrams for a decision that has not been built yet live beside it (`0001-uml.md`). Once the code
exists, its diagrams move into [../INTERACTIONS.md](../INTERACTIONS.md), which describes the
library as it is.
