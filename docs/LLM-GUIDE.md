# tempora: guide for language models

Read this once, top to bottom. It is everything needed to produce a correct forensic timeline
page with tempora. Machine-readable schema: `docs/dataset.schema.json`. A complete small example:
`examples/minimal.json`. Larger worked cases: https://cablepull.github.io/projects/tempora/

## What you produce

One standalone HTML file. Copy this exactly and change only the title and the dataset.

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CASE TITLE</title>
<style>html,body{margin:0;height:100%;background:#0e1116}#app{height:100%}</style>
</head>
<body>
<div id="app"></div>
<script type="module">
const BASE = 'https://cdn.jsdelivr.net/gh/cablepull/tempora@73b5a60da363bcfbc4c2934d3d63b9872db601e2/';
const { mount } = await import(BASE + 'src/index.js');
const dataset = { /* the dataset, as described below */ };
const { timeline, problems } = await mount('#app', dataset);
</script>
</body>
</html>
```

`mount` validates the dataset, builds the timeline, shows the viewer, and lists every problem in a
banner at the top of the page. **A page with a red banner is not finished.** Fix the dataset until
the banner is gone. If you can run code, call `validate(dataset)` (also exported from
`src/index.js`) and fix everything it returns before writing the page.

## The one rule

**A position on the timeline is a claim about when something happened. Make it only when an
artifact supports it.** When you do not know when, say so with the tools below. Never choose a
plausible-looking time.

## The five things people get wrong

1. **Putting a thing on the timeline instead of an observation.** IP addresses, domains, hashes,
   accounts, hosts and files are `entities` (lanes). They have no time. What goes on the timeline
   is each record that mentions them: one `event` per record, in that entity's lane, with that
   record's timestamp and source. An indicator with no dated record gets an entity and **no
   event**; say so in the narrative text.
2. **Adjusting timestamps.** Copy every timestamp exactly as the artifact shows it. Clock error
   goes on the `source` (`clock.offsetUs`), never on the event.
3. **Inventing a time for something that left no record.** Use `"t": null`, `"observed": false`,
   a `basis`, `derivedFrom`, and `before` edges on both sides.
4. **Leaving a silent stretch undeclared.** An empty lane reads as "nothing happened". Declare a
   `gap` with a `cause` for every window where a source has no data.
5. **Citing nothing.** Every narrative step lists in `cites` the event ids its text relies on.

## Dataset

Times are ISO-8601 UTC strings (`"2026-04-07T09:06:02.412Z"`, microseconds allowed) or numbers in
microseconds since the Unix epoch. Durations are numbers in microseconds: one second is 1000000.

```js
{
  meta:       { title, blurb, defaultPivot, incidentWindow: [start, end] },   // defaultPivot: "entity" | "source"
  sources:    [ { id, name, kind, artifact, granularityUs, clock: { offsetUs, uncertaintyUs, note },
                  origin, supplied, verified: { by, how }, feeds } ],
  entities:   [ { id, name, type, group, scope, claims: [ { event, stance, weight, note } ] } ],
  events:     [ { id, entity, source, label, kind, sev,
                  t,                // OR tMin + tMax, OR t: null
                  observed, confidence, basis, derivedFrom, wouldConfirm,
                  uncertaintyUs, learnedAt, artifact, sha256, raw, note } ],
  edges:      [ { from, to, type, minGapUs, maxGapUs, note } ],
  gaps:       [ { source, entity, t0, t1, cause, reason } ],
  clusters:   [ { id, name, events, note } ],
  hypotheses: [ { id, name, summary, claims: [ { event, stance, weight, note } ] } ],
  narrative:  { steps: [ { title, text, window, cites, hypothesis, asOf, pivot, view, challenge } ] }
}
```

### Exact values (anything else is an error)

| Field | Allowed values |
|---|---|
| `edges[].type` | `"causal"`, `"before"`, `"correlated"` |
| `gaps[].cause` | `"tamper"`, `"outage"`, `"retention"`, `"offline"`, `"not-collected"`, `"rollback"`, `"unknown"` |
| `claims[].stance` | `"support"`, `"contradict"` |
| `claims[].weight` | `1` suspected, `2` correlated, `3` direct. `0` or absent: supports nothing |
| `wouldConfirm[].status` | `"open"`, `"requested"`, `"obtained"`, `"unavailable"` |
| `steps[].view` | `"2d"`, `"3d"`. Omit unless a step needs 3D |
| `steps[].pivot` | `"entity"`, `"source"`, `"kind"`, `"group"`. Omit to keep the current lanes |
| `meta.defaultPivot` | `"entity"`, `"source"` |
| `events[].sev` | integer `0` to `5` |

### sources

One per evidence item with its own clock: each host's log, each cloud log, each recorder.

| Field | Need | Meaning |
|---|---|---|
| `id`, `name` | required | key, and label |
| `kind` | optional | groups sources: endpoint, network, cloud, human, inference |
| `artifact` | recommended | where the evidence lives |
| `granularityUs` | when coarse | 1000000 for whole seconds, 60000000 for minutes, 86400000000 for dates |
| `clock.offsetUs` | when known | source clock minus true time. Two minutes fast is `120000000` |
| `clock.uncertaintyUs` | with an estimate | how wrong the offset could be |
| `clock.note` | with any offset | how the offset was measured |
| `origin` | recommended | a label for where the data came from: `"EDR console export"`, `"VPN log from client IT"` |
| `supplied` | when true | `true` if someone other than the investigator provided it (a client export, a user's screenshot, an interview) |
| `verified` | if checked | `{ by, how }`: what supplied data was checked against |
| `feeds` | for relays | id of the source this one only forwards (a SIEM relaying a firewall), so it is not counted as a second witness |

### entities

| Field | Need | Meaning |
|---|---|---|
| `id` | required | key |
| `name` | recommended | lane label |
| `type` | recommended | host, account, ip, domain, file, service, person |
| `group` | recommended | orders lanes. Prefix a digit to control order: `"1 people"`, `"2 hosts"` |

### events

| Field | Need | Meaning |
|---|---|---|
| `entity`, `source` | required | ids that exist |
| `label` | required | one readable line |
| `t` | one of three | timestamp exactly as recorded |
| `tMin` + `tMax` | one of three | start and end as recorded, for anything with duration |
| `t: null` | one of three | no timestamp exists. Requires `observed: false` |
| `id` | if referenced | needed to cite, link, cluster or make a claim about the event |
| `kind` | recommended | dotted type: `logon.rdp`, `proc.start`, `net.flow` |
| `sev` | recommended | 0 background, 1 to 3 relevant, 4 to 5 the case turns on it |
| `observed` | when false | `false` marks an inferred event |
| `basis` | inferred events | the reasoning, in a sentence |
| `confidence` | inferred events | 0 to 1 |
| `derivedFrom` | inferred events | ids of the events this one rests on. Drawn as provenance links |
| `wouldConfirm` | any event | `[{ what, where, status }]`: evidence that would raise confidence |
| `uncertaintyUs` | imprecise times | extra plus-or-minus, for human recollection |
| `artifact`, `raw` | observed events | where the record is, and the record text |
| `sha256` | only if real | 64 hex characters, the hash of the evidence item. Omit if unknown |
| `learnedAt` | when known | when the investigation obtained it |
| `note` | optional | anything a reviewer should know |

### edges, gaps, clusters, hypotheses, steps

- **edges**: `causal` and `before` are enforced as ordering constraints. Use them only where the
  order is logically required. `correlated` is association only (the same activity seen by two
  sources). **Link every pair of records of the same activity with `correlated`**: the number of
  independent sources behind an event is counted from these links and shown to the reader. `maxGapUs` pins two records of the same moment together.
- **gaps**: `source`, `t0`, `t1`, `cause`, `reason` all required. Set `entity` only if the gap is
  specific to one entity. Use `"tamper"` only when evidence was destroyed or switched off on
  purpose, and `"unknown"` when you do not know why.
- **clusters**: named sets of event ids (phases of an incident, a campaign, a burst). The reader
  can highlight one as a set.
- **hypotheses**: at least two, including one you expect to reject. Record evidence against your
  preferred hypothesis as carefully as evidence for it. Give each hypothesis one claim per event,
  with a `note` saying why, for every event that bears on it. Set `weight` by these tests, not by
  feel: **3 direct**, the record itself shows what the hypothesis asserts and no inference is
  needed; **2 correlated**, it does not show it, but an independent source agrees or it is hard
  to explain otherwise; **1 suspected**, it fits, and would fit a competing hypothesis about as
  well. The same scale applies to contradicting claims. Never give 3 to a claim about an inferred
  event. A claim with no weight counts for nothing and is hidden from the reader's focused view. The claims do real work: the viewer
  builds a walkthrough for each hypothesis from them, and tells a reader which evidence in any
  step supports, contradicts or is not addressed by the hypothesis they chose.
- **steps**: `title`, `text`, `window` (`[start, end]`, wide enough for every cited event) and
  `cites` are all a step needs. `hypothesis` is an existing hypothesis id or `null`; a step written for a hypothesis must cite at
  least one event that hypothesis has a claim about. `asOf` hides
  evidence not yet known at that time. `challenge: true` marks a step that cites evidence against
  its own hypothesis on purpose.

## Missing data

| Missing | Do | Never |
|---|---|---|
| The time of an event | `t: null`, `observed: false`, `basis`, `before` edges both sides | invent, average or borrow a time |
| Seconds or time of day | record what exists; set the source's `granularityUs` | pad with `:00` |
| The year or time zone | resolve from another artifact; state it in `clock.note`; widen `clock.uncertaintyUs` until resolved | assume the current year or UTC silently |
| A host's clock offset | offset 0, wide `uncertaintyUs`, a `note` saying it is unmeasured | leave uncertainty at 0 |
| The end of a session | `t` for the start only; say so in `note` | make up a `tMax` |
| Who or which host | an entity such as `unattributed (10.2.8.44)` | attach it to your best guess |
| The evidence hash | omit `sha256` | fabricate one |
| The original record | omit `raw`; keep `artifact`; say so in `note` | reconstruct the text |
| A stretch of a log | a `gap` with the right `cause` | leave the lane empty |
| Why a gap exists | `cause: "unknown"`, and what you checked in `reason` | guess `"tamper"` |
| A source you never received | add the source, no events, one gap over the case with `"not-collected"` | leave the source out |
| Proof for a step in the story | an inferred event with `basis` and `wouldConfirm`, or say it is unproven | cite a nearby event that does not show it |
| Any dated record of an indicator | an entity and no event; say so in the text | place it at an arbitrary time |

## What the checks mean

- **Red banner**: a dataset error or a narrative problem. The message names the path and the fix.
- **Contradicted events** (`timeline.stats.conflicts`): two events violate an ordering constraint
  after clock correction. That is a finding: a forged timestamp, a wrong clock offset, or a wrong
  assumption. Work out which and say so in a step that cites both events. Do not delete the edge.
- **Undeclared silences** (`timeline.gaps` with `kind: "detected"`): a source went quiet when it
  is normally busy. Explain it, declare it, or state that the cause is unknown.

## Complete example

This is `examples/minimal.json`. It builds with no errors and no warnings.

```json
{
  "meta": { "title": "Minimal example: a phishing download", "blurb": "Fictional. Eight events that use every part of the dataset format.", "defaultPivot": "entity" },
  "sources": [
    { "id": "mail", "name": "Mail gateway log", "kind": "cloud", "origin": "Collected by the investigation", "artifact": "gateway trace export", "granularityUs": 1000000 },
    { "id": "proxy", "name": "Web proxy log", "kind": "network", "origin": "Collected by the investigation", "artifact": "proxy access.log", "granularityUs": 1000000 },
    { "id": "edr", "name": "Endpoint telemetry", "kind": "endpoint", "origin": "Collected by the investigation", "artifact": "EDR export, LAPTOP-22" },
    { "id": "fw", "name": "Firewall log", "kind": "network", "origin": "Collected by the investigation", "artifact": "firewall syslog", "granularityUs": 1000000,
      "clock": { "offsetUs": 120000000, "uncertaintyUs": 2000000, "note": "Firewall clock 2 minutes fast, measured against endpoint telemetry for the same connection." } },
    { "id": "whois", "name": "Domain registration record", "kind": "enrichment", "origin": "Public lookup", "artifact": "WHOIS lookup", "granularityUs": 86400000000 },
    { "id": "helpdesk", "name": "Helpdesk tickets", "kind": "human", "origin": "Reported by the user", "supplied": true, "artifact": "ticket export", "granularityUs": 60000000 },
    { "id": "analyst", "name": "Analyst reasoning", "kind": "inference" }
  ],
  "entities": [
    { "id": "j.ortiz", "name": "j.ortiz", "type": "account", "group": "1 people" },
    { "id": "LAPTOP-22", "name": "LAPTOP-22", "type": "host", "group": "2 hosts" },
    { "id": "share-domain", "name": "files.example-share.net", "type": "domain", "group": "3 indicators" },
    { "id": "ip-50", "name": "203.0.113.50", "type": "ip", "group": "3 indicators" }
  ],
  "events": [
    { "id": "w1", "t": "2026-04-05T00:00:00Z", "entity": "share-domain", "source": "whois", "kind": "domain.registered", "label": "files.example-share.net registered", "sev": 2 },
    { "id": "m1", "t": "2026-04-07T09:02:11Z", "entity": "j.ortiz", "source": "mail", "kind": "mail.deliver", "label": "Mail with a link to files.example-share.net delivered to j.ortiz", "sev": 2,
      "raw": "2026-04-07T09:02:11Z delivered rcpt=j.ortiz@example.org subject=\"Invoice 4471\" url=files.example-share.net/invoice.iso" },
    { "id": "p1", "t": "2026-04-07T09:05:40Z", "entity": "share-domain", "source": "proxy", "kind": "web.request", "label": "LAPTOP-22 downloads invoice.iso from files.example-share.net", "sev": 3 },
    { "id": "e1", "t": "2026-04-07T09:06:02.412Z", "entity": "LAPTOP-22", "source": "edr", "kind": "proc.start", "label": "invoice.iso mounted; setup.exe started by j.ortiz", "sev": 4,
      "raw": "ProcessCreate image=E:\\setup.exe user=j.ortiz parent=explorer.exe" },
    { "id": "e2", "t": "2026-04-07T09:06:09.870Z", "entity": "LAPTOP-22", "source": "edr", "kind": "net.connect", "label": "setup.exe connects to 203.0.113.50:443", "sev": 4 },
    { "id": "f1", "tMin": "2026-04-07T09:08:09Z", "tMax": "2026-04-07T09:19:30Z", "entity": "ip-50", "source": "fw", "kind": "net.flow", "label": "LAPTOP-22 to 203.0.113.50:443, 18 MB outbound", "sev": 5,
      "wouldConfirm": [ { "what": "What the 18 MB contained", "where": "TLS inspection was not enabled; receiving host by legal process", "status": "unavailable" } ] },
    { "id": "x1", "t": null, "entity": "LAPTOP-22", "source": "analyst", "kind": "collection", "label": "Documents gathered for upload", "sev": 3,
      "observed": false, "confidence": 0.6, "basis": "18 MB left the laptop minutes after an unknown program started. Nothing records which files were read.",
      "derivedFrom": ["e2", "f1"],
      "wouldConfirm": [ { "what": "File access records on LAPTOP-22 for 09:06 to 09:19", "where": "endpoint telemetry, extended retention", "status": "requested" } ] },
    { "id": "h1", "t": "2026-04-07T10:40:00Z", "entity": "j.ortiz", "source": "helpdesk", "kind": "ticket", "label": "j.ortiz reports the laptop \"went slow after opening an invoice\"", "sev": 1, "uncertaintyUs": 600000000 }
  ],
  "edges": [
    { "from": "w1", "to": "m1", "type": "before", "note": "the domain must exist before it is mailed out" },
    { "from": "m1", "to": "p1", "type": "causal", "note": "link in the mail" },
    { "from": "p1", "to": "e1", "type": "causal", "note": "downloaded file opened" },
    { "from": "e1", "to": "e2", "type": "causal", "note": "same process" },
    { "from": "e2", "to": "f1", "type": "correlated", "note": "the same connection, seen by two sources" },
    { "from": "e2", "to": "x1", "type": "before", "note": "collection follows the program starting" },
    { "from": "x1", "to": "f1", "type": "before", "note": "collection precedes the end of the upload" }
  ],
  "gaps": [
    { "source": "edr", "entity": "LAPTOP-22", "t0": "2026-04-07T09:25:00Z", "t1": "2026-04-07T10:30:00Z", "cause": "offline", "reason": "Laptop lid closed; no telemetry while asleep." }
  ],
  "clusters": [
    { "id": "c1", "name": "Delivery", "events": ["w1", "m1", "p1"] },
    { "id": "c2", "name": "Execution and upload", "events": ["e1", "e2", "x1", "f1"] }
  ],
  "hypotheses": [
    { "id": "H1", "name": "Phishing leading to data theft", "summary": "A lure delivered a program that uploaded data.",
      "claims": [ { "event": "p1", "stance": "support", "weight": 2 }, { "event": "e2", "stance": "support", "weight": 2 }, { "event": "f1", "stance": "support", "weight": 3, "note": "18 MB outbound to a host never seen before" }, { "event": "w1", "stance": "support", "weight": 1, "note": "domain two days old" } ] },
    { "id": "H2", "name": "Legitimate software install", "summary": "The user installed something they meant to.",
      "claims": [ { "event": "e1", "stance": "support", "weight": 2, "note": "the user ran it themselves" }, { "event": "w1", "stance": "contradict", "weight": 2 }, { "event": "f1", "stance": "contradict", "weight": 3, "note": "installers download; they do not upload 18 MB" } ] }
  ],
  "narrative": { "steps": [
    { "title": "1. A link, a download, a program", "text": "A mail delivers a link at 09:02. The file is downloaded at 09:05 and opened 22 seconds later.",
      "window": ["2026-04-07T09:00:00Z", "2026-04-07T09:08:00Z"], "cites": ["m1", "p1", "e1"], "hypothesis": "H1" },
    { "title": "2. Two clocks, one connection", "text": "The endpoint sees the connection at 09:06:09. The firewall, two minutes fast, logs the same flow at 09:08:09 and shows 18 MB leaving over eleven minutes. What was sent is inferred, not observed.",
      "window": ["2026-04-07T09:05:00Z", "2026-04-07T09:22:00Z"], "cites": ["e2", "f1", "x1"], "hypothesis": "H1" },
    { "title": "3. Could it be innocent?", "text": "The user did run the program themselves. But the domain was two days old and the traffic went out, not in.",
      "window": ["2026-04-04T12:00:00Z", "2026-04-07T11:00:00Z"], "cites": ["w1", "e1", "f1"], "hypothesis": "H2", "challenge": true }
  ] }
}
```

## Is each asset compromised?

In an incident, every host, account and service that matters needs an answer. Do not write a
hypothesis per asset. Write the evidence on the entity, in the same shape as a hypothesis claim,
and the page works out the status.

```json
{ "id": "bastion-1", "name": "bastion-1", "type": "host", "scope": "Access path",
  "claims": [
    { "event": "d5", "stance": "support",    "weight": 3, "note": "sensor removed by root" },
    { "event": "z1", "stance": "contradict", "weight": 3, "note": "swept and compared with its build image" }
  ] }
```

- `stance` is toward "this asset is compromised". `weight` uses the same three tests: 3 direct,
  2 correlated, 1 suspected.
- An event can carry a claim for a hypothesis and a claim for an asset, with different weights.
  They answer different questions.
- `scope` is an optional group name (a segment, a team, a system set). It is separate from
  `group`, which only orders lanes.
- Set `meta.incidentWindow: [start, end]`. An asset with no evidence is reported as "no
  evidence" only if a source watched it for that whole window with no gap. Otherwise it is "not
  assessable", which is the honest answer when nobody could have seen.
- A source watches an entity when it has events for it. If a source covers an entity it logged
  nothing for, say so: `sources[].covers: ["<entity id>"]`.
- Only direct evidence clears an asset. Record it when you have it: a verified clean image, a
  full sweep.
- Never write these claims on the event. The validator rejects `events[].bearsOn`.

The statuses are: confirmed, likely, suspected, disputed (strong evidence both ways), cleared,
no evidence, not assessable.

## What the reader does with it

Nothing here needs code from you; it is why the fields above matter. When the reader chooses a
hypothesis, the page hides everything that hypothesis makes no weighted claim about. Evidence
gaps, contradicted events and evidence against the hypothesis always stay. Claims are drawn by
tier (direct, correlated, suspected), with the number of independent sources, and supplied data
is marked until verified. From the View menu the reader can export what they are looking at as
CSV; `exportCSV(timeline)` returns the same text if you need it in code.

## Live cases: adding evidence after the page is built

Only when you are connected to a system that keeps producing evidence. `mount` returns the
timeline; call `append` on it with a patch in the same shapes as the dataset. Nothing else about
the dataset changes.

```js
const { timeline } = await mount('#app', dataset);

const summary = timeline.append({
  events: [{ id: 'e9', t: '2026-04-07T10:02:11Z', source: 'edr', entity: 'ws7', kind: 'proc.start', label: 'rclone.exe started', sev: 4 }],
  edges:  [{ from: 'e5', to: 'e9', type: 'causal' }],
  claims: [{ hypothesis: 'H1', event: 'e9', stance: 'support', weight: 2, note: 'exfiltration tool' }],
});
// summary: { added, revised, withdrawn, moved, conclusions: [{ kind, message, events }] }
```

| To do this | Put this in the patch |
|---|---|
| Add an event | a new object in `events` with an `id` not used before |
| Correct an event | the same `id` in `events` with only the fields that changed |
| Remove an event that was wrong | `withdraw: { events: ['e9'] }` |
| Say how a hypothesis reads an event | `claims: [{ hypothesis, event, stance, weight, note }]` |
| Add a link, gap, cluster member, source, entity, step | the usual object in `edges`, `gaps`, `clusters`, `sources`, `entities`, `steps` |

Rules: give every appended event an `id`, so it can be corrected later. Send one patch per burst,
not one per event. Add the claim in the same patch as the event it is about, or readers looking
through that hypothesis are not told. `append` throws and changes nothing if the patch is
malformed. Do not rebuild the page to add evidence: the reader would lose their place.

## Limits to state when relevant

- The page loads the library from cdn.jsdelivr.net and cannot be opened offline as built.
- The dataset sits in the HTML in clear text: handle the file as case material.
- Hypothesis scores are a plain weighted sum of your own weights. They organise the argument and
  do not decide it.
- The library's checks have been exercised on synthetic cases only.
