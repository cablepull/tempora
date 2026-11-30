// Version 0.2: validator, tolerant input, focus sets, provenance links, clusters, LLM guide.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { make, scenarios } from './helpers.mjs';
import { validate } from '../src/analysis/validate.js';
import { lintNarrative } from '../src/analysis/narrative.js';
import { gapLabel, gapColor, DARK } from '../src/render/theme.js';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const minimal = () => JSON.parse(read('../examples/minimal.json'));
const serious = (list) => list.filter((p) => p.level !== 'info');

test('validate: every scenario and the minimal example are clean', () => {
  for (const sc of scenarios) assert.deepEqual(serious(validate(sc.build())), [], sc.id);
  assert.deepEqual(serious(validate(minimal())), []);
});

test('validate: reports every problem at once, with paths', () => {
  const ds = minimal();
  ds.events[1].entity = 'nobody';                       // unknown entity
  delete ds.events[2].t;                                // observed, no timestamp
  ds.events[3].sha256 = 'abc123';                       // not a real hash
  ds.events[6].derivedFrom.push('ghost');               // unknown provenance link
  delete ds.gaps[0].cause;                              // no cause
  ds.edges[0].type = 'leads-to';                        // bad enum
  ds.narrative.steps[0].view = 'timeline';              // the bug that hid the graph
  ds.narrative.steps[1].pivot = 'host';
  ds.narrative.steps[2].cites.push('nope');
  ds.hypotheses[0].claims[0].stance = 'agrees';
  const got = validate(ds), paths = got.map((p) => p.path);
  for (const want of ['events[1].entity', 'events[2].t', 'events[3].sha256', 'events[6].derivedFrom[2]', 'gaps[0].cause', 'edges[0].type',
    'narrative.steps[0].view', 'narrative.steps[1].pivot', 'narrative.steps[2].cites[3]', 'hypotheses[0].claims[0].stance']) assert.ok(paths.includes(want), `missing ${want} in ${paths}`);
  assert.ok(got.find((p) => p.path === 'events[2].t').message.includes('observed: false'), 'the message says how to fix it');
  assert.equal(validate(null)[0].level, 'error');
});

test('tolerant input: ISO step windows, mixed-case view, bad view and pivot never break a walkthrough', async () => {
  const ds = minimal();
  ds.narrative.steps[0].view = '2D'; ds.narrative.steps[1].view = 'timeline'; ds.narrative.steps[1].pivot = 'host'; ds.narrative.steps[2].hypothesis = 'H9';
  const tl = await make(ds, 'js'), steps = tl.store.narrative.steps;
  assert.equal(typeof steps[0].window[0], 'number'); assert.equal(steps[0].view, '2d');
  for (let k = 0; k < 3; k++) assert.doesNotThrow(() => tl.goStep(k));
  assert.equal(tl.view.pivot, 'entity'); assert.equal(tl.view.hypothesis, null);
  assert.ok(tl.issues.some((p) => p.path === 'narrative.steps[1].view'), 'and the problems are still reported');
});

test('gaps: a missing cause is neutral, and only an explicit tamper is drawn as destroyed', async () => {
  const ds = minimal(); delete ds.gaps[0].cause;
  ds.gaps.push({ source: 'proxy', t0: '2026-04-07T09:30:00Z', t1: '2026-04-07T09:40:00Z', cause: 'tamper', reason: 'log deleted' });
  const tl = await make(ds, 'js'), [a] = tl.gaps.filter((g) => g.source === 'edr'), [b] = tl.gaps.filter((g) => g.source === 'proxy');
  assert.equal(a.cause, 'unknown'); assert.equal(gapLabel(a), 'CAUSE UNKNOWN'); assert.equal(gapColor(DARK, a), DARK.gapBenign);
  assert.equal(gapLabel(b), 'DESTROYED'); assert.equal(gapColor(DARK, b), DARK.gapDeclared);
});

test('focus: selection gives direct links and provenance with reasons; trace follows the chain', async () => {
  const tl = await make(minimal(), 'js'), s = tl.store, ix = (id) => s.eventIds.get(id), ids = (set) => [...set].map((i) => s.rows[i].id).sort();
  assert.equal(tl.focus().origin, null);
  tl.select(ix('x1'));
  let f = tl.focus();
  assert.deepEqual(ids(f.set), ['e2', 'f1', 'x1']);
  assert.equal(f.why.get(ix('e2')), 'must come before it');
  assert.deepEqual(f.prov.map(([a, b]) => s.rows[a].id + '>' + s.rows[b].id).sort(), ['e2>x1', 'f1>x1']);
  tl.select(ix('e2'));
  assert.equal(tl.focus().why.get(ix('x1')), 'must come after it');
  assert.equal(tl.focus().why.get(ix('f1')), 'correlated with it');
  tl.setTrace(true);
  f = tl.focus();
  assert.deepEqual(ids(f.set), ['e1', 'e2', 'f1', 'm1', 'p1', 'w1', 'x1']);
  assert.equal(f.why.get(ix('w1')), 'upstream in the chain');
  tl.select(ix('f1')); tl.setTrace(false);
  assert.equal(tl.focus().why.get(ix('x1')), 'must come before it');
});

test('focus: clusters and narrative steps highlight sets', async () => {
  const tl = await make(minimal(), 'js'), s = tl.store, ids = (set) => [...set].map((i) => s.rows[i].id).sort();
  tl.selectCluster('c2');
  let f = tl.focus();
  assert.equal(f.origin, 'cluster'); assert.deepEqual(ids(f.set), ['e1', 'e2', 'f1', 'x1']); assert.equal(f.prov.length, 2);
  tl.goStep(0); f = tl.focus();
  assert.equal(f.origin, 'step'); assert.deepEqual(ids(f.set), ['e1', 'm1', 'p1']);
  assert.equal(tl.view.cluster, null, 'entering a step clears the cluster');
  assert.deepEqual(tl.info(s.eventIds.get('x1')).wouldConfirm.map((w) => w.status), ['requested']);
  assert.deepEqual(tl.info(s.eventIds.get('x1')).clusters.map((c) => c.id), ['c2']);
});

test('LLM guide: its example is the minimal dataset, builds clean, and uses only documented values', async () => {
  const guide = read('../docs/LLM-GUIDE.md');
  const block = /```json\n([\s\S]*?)\n```/.exec(guide)[1];
  assert.deepEqual(JSON.parse(block), minimal());
  const tl = await make(JSON.parse(block), 'wasm');
  assert.deepEqual(serious(tl.issues), []); assert.deepEqual(lintNarrative(tl).filter((l) => l.level !== 'info'), []); assert.deepEqual(tl.stats.conflicts, []);
  const schema = JSON.parse(read('../docs/dataset.schema.json'));
  assert.deepEqual(schema.properties.gaps.items.properties.cause.enum, ['tamper', 'outage', 'retention', 'offline', 'not-collected', 'rollback', 'unknown']);
  for (const v of schema.properties.gaps.items.properties.cause.enum) assert.ok(guide.includes(`"${v}"`), `guide documents ${v}`);
});
