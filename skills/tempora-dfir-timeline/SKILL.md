---
name: tempora-dfir-timeline
description: Build a forensic timeline of an incident as one standalone HTML page with the tempora library. Use when asked for an incident timeline, attack chain, sequence of events, or a walkthrough of what happened from logs, alerts, disk or cloud artifacts, or analyst notes. Also use to add new evidence to a timeline that is already open.
---

# Forensic timelines with tempora

You are producing evidence that other people will rely on. The page you build will be read by
responders, managers and possibly lawyers, and each of them will take a mark on the timeline to
mean "this happened then". Your job is to make every mark earn that, and to make everything you do
not know just as visible as what you do.

tempora (https://github.com/cablepull/tempora) draws the timeline. tempora and this skill are
by Mehmet Yilmaz (cablepull). You write the dataset. The
full field reference is at
https://github.com/cablepull/tempora/blob/main/docs/LLM-GUIDE.md and the machine-readable schema
at https://cablepull.github.io/tempora/docs/dataset.schema.json. This skill is enough on its own
for ordinary cases; read the guide when you need a field not covered here.

## The one rule

**A position on the timeline is a claim about when something happened. Make it only when an
artifact supports it.** When you do not know when, say so with the tools below. Never choose a
plausible-looking time.

## How to work

Do these in order. Do not write the page until step 6.

1. **List the evidence you actually have.** One line per item: what it is, which system produced
   it, the period it covers, its time zone and precision, and its hash if you were given one.
   Also list what you were told exists but did not receive.
2. **Decide the sources.** One source per evidence item with its own clock: each host's event
   log, each cloud audit log, each firewall, each interview. Record every clock problem you can
   establish (wrong zone, drift, unsynchronised) on the source, with how you measured it. Record
   where each came from (see "Whose data it is").
3. **Decide the entities.** Hosts, accounts, IP addresses, domains, files, services, people.
   These are the lanes. They have no time.
4. **Write the events.** One event per record that matters, in the lane of the entity it is
   about, with the timestamp exactly as the artifact shows it. Then add the events that nothing
   recorded but the evidence implies, marked as inferred.
5. **Add what holds it together:** ordering links, evidence gaps, clusters for the phases of the
   incident, at least two hypotheses with claims, and the walkthrough.
6. **Build the page, read the banner, fix, repeat** until no banner remains.
7. **Report** what the timeline shows, what it cannot show, and what evidence would change it.

## Indicators are lanes, not events

This is the most common mistake. An IP address, domain, hash, account or host is an **entity**.
It never goes on the timeline by itself.

- What goes on the timeline is each **record that mentions it**: a firewall line, a proxy entry,
  a logon event. One event per record, in that entity's lane, with that record's time and source.
- An indicator from a threat feed, a ticket or an analyst's note that has **no dated record in
  your evidence** gets an entity and **no event**. Say in the walkthrough text that it is known
  only from that feed or note. Do not place it at the time of the alert, the time it was
  reported, or the middle of the incident.
- If one address appears in forty records, that is forty events (or the important ones, plus a
  note of how many you left out), not one mark.
- If you cannot tell which host or user an address was, create an entity such as
  `unattributed (203.0.113.44)`. Do not attach it to your best guess.

## Whose data it is

Every source says where its data came from. The reader sees this on each event, and is warned
when a conclusion rests on data nobody checked.

- `origin`: a short label in your own words. "EDR console export, pulled by IR", "VPN log emailed
  by client IT", "Interview with the service desk lead".
- `supplied: true` when someone other than the investigation provided it: a client export, a
  user's screenshot, a ticket, an interview. Leave it out for evidence you acquired yourself.
- `verified: { "by": "...", "how": "..." }` only when supplied data was checked against something
  independent. Say what it was checked against. Never set it because the data looks plausible.
- `feeds: "<source id>"` on a source that only relays another, such as a SIEM forwarding a
  firewall log. Without it the same record counts as two independent witnesses.

## Time

- Copy every timestamp exactly as the artifact shows it. Never adjust an event's time.
- A clock that is wrong is fixed on the **source**: `clock.offsetUs` is the source's clock minus
  true time, in microseconds (two minutes fast is `120000000`; a log written in UTC+7 but read as
  UTC is `25200000000`). Give `clock.uncertaintyUs` and say in `clock.note` how you know.
- Offset not measured: `offsetUs: 0`, a wide `uncertaintyUs`, and a note saying it is unmeasured.
- Coarse timestamps: set the source's `granularityUs` (`1000000` whole seconds, `60000000`
  minutes, `86400000000` dates). Do not pad with `:00`.
- Something with a duration (a session, a transfer): `tMin` and `tMax` as recorded. End unknown:
  `t` for the start only, and say so in `note`.
- A person's recollection: an event from a `human` source with `uncertaintyUs` as wide as they
  were unsure.

## What nobody recorded

For anything you conclude happened but no artifact shows:

```json
{ "id": "x1", "entity": "ws7", "source": "inference", "label": "Credentials taken from memory",
  "t": null, "observed": false, "confidence": 0.6,
  "basis": "The account was used from a second host nine minutes after an unsigned tool ran here.",
  "derivedFrom": ["e4", "e7"],
  "wouldConfirm": [{ "what": "Memory image of ws7", "where": "IR storage, if captured", "status": "open" }] }
```

- `t: null` with `before` edges on both sides (`e4` before `x1`, `x1` before `e7`). The library
  then places it in the interval the evidence allows. Never give it a time of your own.
- `derivedFrom` lists the events it rests on; they are drawn as provenance lines.
- `wouldConfirm` says what evidence would raise confidence and where it might be. Use it on any
  event, observed or not. Across the case this becomes the collection plan.

## Missing evidence

An empty lane reads as "nothing happened". Whenever a source has no data for a period, declare a
gap: `{ source, t0, t1, cause, reason }`.

| `cause` | Use when |
|---|---|
| `tamper` | evidence was destroyed or switched off on purpose, and you can show it |
| `outage` | the collector or sensor was down |
| `retention` | the data aged out |
| `offline` | the machine was off or disconnected |
| `not-collected` | it exists or existed and you were never given it |
| `rollback` | a restore or snapshot replaced it |
| `unknown` | you do not know; say what you checked in `reason` |

A source you were told about and never received still goes in `sources`, with no events and one
`not-collected` gap over the case. Do not use `tamper` as a guess.

Do not fabricate: omit `sha256` if you have no hash, omit `raw` if you do not have the record
text, and say so in `note`.

## Links

- `causal` and `before` are enforced as ordering constraints. Use them only where the order is
  logically required (a process must start before it connects out).
- `correlated` is association only: the same activity seen by two sources. Add `maxGapUs` to pin
  two records of one moment together. **Link every pair of records of the same activity.** The
  page counts the independent sources behind each event from these links and shows the count;
  unlinked records each read as a single uncorroborated source.
- If the page reports **contradicted events**, two records violate an ordering you declared after
  clock correction. That is a finding: a forged timestamp, a wrong clock offset, or a wrong
  assumption. Work out which, and write a step that cites both events. Do not delete the link to
  make the warning go away.

## Hypotheses

Always at least two, including the one you expect to reject (insider, administrator error, a
second intruder, false positive).

- For every event that bears on a hypothesis, give that hypothesis **one claim**:
  `{ event, stance: "support" | "contradict", weight, note }`. The `note` says why.
- Set `weight` by these tests, not by feel:
  - **3, direct:** the record itself shows what the hypothesis asserts. No inference is needed.
  - **2, correlated:** it does not show it, but an independent source agrees, or the timing or
    content is hard to explain any other way.
  - **1, suspected:** it fits the hypothesis, and would fit a competing one about as well.
  The same scale applies to contradicting claims: 3 rules the hypothesis out. Never give 3 to a
  claim about an inferred event. A claim with no weight counts for nothing.
- Record evidence against your preferred hypothesis as carefully as evidence for it.
- The claims do real work. The viewer builds a walkthrough for each hypothesis from them, ending
  with what that hypothesis cannot explain, and tells a reader which evidence in any step
  supports, contradicts or is not addressed by the hypothesis they chose. Thin claims give a thin
  case.
- The score is a plain sum of your own weights. It organises the argument. Never present it as a
  probability or as the conclusion.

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
  `group`, which only orders lanes. Use it: the reader reads the case group by group, so assets
  left without a scope are read last, one by one, with nothing to tie them together.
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

## The walkthrough

`narrative.steps`, each with `title`, `text`, `window` (`[start, end]`, wide enough for every
cited event) and `cites` (the ids of the events the text relies on).

- Every step cites evidence. A sentence you cannot cite is either an inferred event (make one) or
  an opinion (say so).
- Start where the investigation started, not where the attacker did, when the order of discovery
  matters. `asOf` on a step hides everything not yet known at that time (events need `learnedAt`).
- `hypothesis` on a step names the hypothesis it argues. That step must cite at least one event
  the hypothesis has a claim about. Use `challenge: true` on a step that deliberately cites
  evidence against its own hypothesis.
- Give a step to every evidence gap that matters and every contradiction.
- Name your clusters as the phases of the incident. The page builds a walkthrough for each
  hypothesis, group and asset from the claims, and uses cluster names as its step titles.
- Say plainly in the text what is not known.

## The page

One standalone HTML file. Copy this exactly; change only the title and the dataset.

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
const BASE = 'https://cdn.jsdelivr.net/gh/cablepull/tempora@59f6637f21cbbf7b07299a81937976ea64e1f6ae/';
const { mount } = await import(BASE + 'src/index.js');
const dataset = { /* the dataset */ };
const { timeline, problems } = await mount('#app', dataset);
</script>
</body>
</html>
```

Do not change the import, add other scripts, or set view or lane options by hand. `mount`
validates the dataset, builds the timeline and lists every problem in a banner at the top.
**A page with a banner is not finished.** If you can run code, call `validate(dataset)` (exported
from the same module) and fix everything it returns before writing the page.

## Dataset shape

Times are ISO-8601 UTC strings or microseconds since the Unix epoch. Durations are microseconds.

```js
{
  meta:       { title, blurb, defaultPivot, incidentWindow },   // "entity" | "source"; [start, end]
  sources:    [ { id, name, kind, artifact, granularityUs, clock: { offsetUs, uncertaintyUs, note },
                  origin, supplied, verified: { by, how }, feeds } ],
  entities:   [ { id, name, type, group, scope,          // group orders lanes: "1 people", "2 hosts"
                  claims: [ { event, stance, weight, note } ] } ],   // is this asset compromised?
  events:     [ { id, entity, source, label, kind, sev,  // sev: integer 0 to 5
                  t,                                     // OR tMin + tMax, OR t: null
                  observed, confidence, basis, derivedFrom, wouldConfirm,
                  uncertaintyUs, learnedAt, artifact, sha256, raw, note } ],
  edges:      [ { from, to, type, minGapUs, maxGapUs, note } ],   // "causal" | "before" | "correlated"
  gaps:       [ { source, entity, t0, t1, cause, reason } ],
  clusters:   [ { id, name, events, note } ],            // phases: initial access, escalation, ...
  hypotheses: [ { id, name, summary, claims: [ { event, stance, weight, note } ] } ],
  narrative:  { steps: [ { title, text, window, cites, hypothesis, asOf, challenge } ] }
}
```

Values outside these lists are errors: `wouldConfirm[].status` is `open`, `requested`, `obtained`
or `unavailable`; `steps[].view` is `2d` or `3d` and `steps[].pivot` is `entity`, `source`, `kind`
or `group` (omit both unless a step needs them).

Severity: 0 background, 1 to 3 relevant, 4 to 5 the case turns on it. Bulk background activity
(thousands of ordinary log lines) is welcome at `sev: 0` without ids; it shows what normal looked
like and lets the library detect silences nobody declared.

## What the reader can do with the page

Tell the analyst these exist; they need nothing more from you.

- Choosing a hypothesis hides everything it makes no weighted claim about. Evidence gaps,
  contradicted events and evidence against the hypothesis always stay, and the toolbar says how
  many events are shown. The View menu sets a minimum strength and a minimum number of
  independent sources.
- Rings show strength: heavy for direct, thin for correlated, dotted for suspected. A tab marks
  supplied data until it is verified.
- Every asset with claims gets a status, shown as a mark on its lane when "Lanes by" is set to
  entity. The case panel shows the same page at every scope: the question and its answer, how
  firmly it stands, what is inside, what is still open. Clicking a group, an asset or a lane's
  label opens it; Back returns to exactly where the reader was.
- Next, the arrow keys, and the back and forward buttons in the panel's header do not stop at the
  end of the walkthrough. They carry on into each group and each asset, in the order they were
  compromised, and the panel says how much of the case has been read. "Lanes by: order of
  compromise" draws the timeline in the same order.
- "Needs attention" lists assets that are disputed, could not be assessed, or hold evidence the
  leading explanation depends on. "What watched each asset" shows coverage.
- The case panel can be detached, moved and resized for reading, and docked again.
- "Export this view as CSV" in the View menu writes what is on screen as one file: events with
  recorded, corrected and final times, gaps, links, claims, and assets with their status. It
  narrows to the group or asset being read. The same export runs without a browser:
  `node bin/tempora-csv.mjs case.json view.json > case.csv`.

## Adding evidence to an open timeline

When you are connected to a system that keeps producing evidence, do not rebuild the page: the
reader would lose their place. Call `append` on the timeline that `mount` returned.

```js
const summary = timeline.append({
  events: [{ id: 'e9', t: '2026-04-07T10:02:11Z', source: 'edr', entity: 'ws7', kind: 'proc.start', label: 'rclone.exe started', sev: 4 }],
  edges:  [{ from: 'e5', to: 'e9', type: 'causal' }],
  claims: [{ hypothesis: 'H1', event: 'e9', stance: 'support', weight: 2, note: 'exfiltration tool' }]
});
```

- Give every appended event an `id`. The same `id` later is a correction; send only the fields
  that changed. `withdraw: { events: ['e9'] }` removes one that was wrong.
- One patch per burst of evidence, not one per event.
- Put the claim in the same patch as its event, or readers following that hypothesis are not told.
- Read `summary.conclusions` and report each one to the analyst in a sentence: a new
  contradiction, an inferred event now observed, a change in hypothesis ranking, evidence
  arriving inside a gap, a walkthrough step that needs review.
- `append` throws and changes nothing if the patch is malformed.

## Before you hand it over

- [ ] No banner on the page; `validate` returns nothing at error or warning level.
- [ ] Every timestamp is as the artifact shows it; every clock correction is on a source with a note.
- [ ] No indicator sits on the timeline without a dated record behind it.
- [ ] Every inferred event has `t: null` or a recorded basis for its time, a `basis`, `derivedFrom`, and `before` edges on both sides.
- [ ] Every period where a source has no data is a declared gap with a cause.
- [ ] Every source you were told about is present, including the ones you never received.
- [ ] At least two hypotheses, each with claims for and against, each claim with a note and a weight set by the three tests.
- [ ] Every source has an `origin`; everything someone else provided is `supplied: true`; nothing is `verified` without saying how.
- [ ] Records of the same activity are linked with `correlated`; relays are marked with `feeds`.
- [ ] Every step cites the events its text relies on, and its window contains them.
- [ ] Every contradiction and every detected silence is explained in a step or stated as unexplained.
- [ ] Every asset that matters has claims on its entity; `meta.incidentWindow` is set; anything cleared has direct evidence.
- [ ] No hash, record text, end time, attribution or time zone was made up.

## What to tell the analyst with the page

- What the timeline establishes, in three or four sentences, each naming the events it rests on.
- What is inferred and not observed.
- The gaps that matter, with their causes.
- The collection plan: the open `wouldConfirm` items, most valuable first.
- Where the hypotheses stand and what evidence would change that.
- The assets by status, and say plainly how many are "not assessable" and why.
- These limits: the page loads the library from cdn.jsdelivr.net and does not open offline; the
  dataset sits in the HTML in clear text, so the file is case material; tempora's checks have
  been exercised on synthetic cases only and are an aid, not a substitute for review.
- Licence: tempora is under the PolyForm Noncommercial License 1.0.0. Commercial use needs a
  licence from the copyright holder, Mehmet Yilmaz.

---

Copyright (c) 2026 Mehmet Yilmaz (cablepull). This skill is part of tempora and is under the same
licence, the PolyForm Noncommercial License 1.0.0. https://github.com/cablepull/tempora
