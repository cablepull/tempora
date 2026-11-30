// 0.3: relevance, generated hypothesis walkthroughs, the sticky lens, and live additions.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { make, scenarios } from './helpers.mjs';
import { relevance, omitted, stepStates, matrix } from '../src/analysis/relevance.js';
import { splitForReplay } from '../src/analysis/replay.js';
import { lintNarrative } from '../src/analysis/narrative.js';
import { validate } from '../src/analysis/validate.js';

const minimal = () => JSON.parse(fs.readFileSync(new URL('../examples/minimal.json', import.meta.url)));
const intrusion = () => scenarios.find((s) => s.id === 'intrusion').build();

test('relevance sorts cited events into support, contradict and not addressed', async () => {
  const tl = await make(intrusion(), 'js'), s = tl.store;
  const h2 = tl.hyp.find((h) => h.id === 'H2');
  const idx = [...h2.byEvent.keys()].slice(0, 4), outside = [...Array(s.n).keys()].find((i) => !h2.byEvent.has(i));
  const r = relevance(tl, [...idx, outside], 'H2');
  assert.equal(r.support.length + r.contradict.length, 4);
  assert.deepEqual(r.silent, [outside]);
  assert.equal(relevance(tl, [outside], 'H2').state, 'silent');
  assert.equal(relevance(tl, idx, 'nope'), null);
  const m = matrix(tl, idx);
  assert.deepEqual(m.hypotheses, tl.hyp.map((h) => h.id));
  assert.ok(m.rows.every((row) => row.cells[m.hypotheses.indexOf('H2')] !== null));
});

test('omitted lists claimed events in a window that a step did not cite', async () => {
  const tl = await make(intrusion(), 'js'), s = tl.store;
  const all = omitted(tl, 'H1', s.range[0], s.range[1]);
  assert.equal(all.length, tl.hyp.find((h) => h.id === 'H1').byEvent.size);
  const skip = new Set([all[0].i]);
  assert.equal(omitted(tl, 'H1', s.range[0], s.range[1], skip).length, all.length - 1);
});

test('every hypothesis gets a generated walkthrough that covers all its claims and ends with what it cannot explain', async () => {
  for (const sc of scenarios) {
    const tl = await make(sc.build(), 'js');
    assert.equal(tl.stories.length, tl.hyp.length + 1);
    assert.equal(tl.stories[0].id, 'main');
    for (const h of tl.hyp) {
      const story = tl.stories.find((x) => x.id === 'hyp:' + h.id);
      assert.ok(story.generated && story.steps.length >= 2, `${sc.id} ${h.id}`);
      const last = story.steps[story.steps.length - 1];
      assert.ok(last.closing);
      const cited = new Set(story.steps.slice(0, -1).flatMap((st) => st.cites));
      for (const i of h.byEvent.keys()) assert.ok(cited.has(tl.store.rows[i].id), `${sc.id} ${h.id} misses ${tl.store.rows[i].id}`);
      for (const st of story.steps) { assert.equal(st.hypothesis, h.id); assert.ok(st.window[0] < st.window[1]); for (const id of st.cites) assert.ok(tl.store.eventIds.has(id)); }
    }
  }
});

test('a hypothesis chosen by hand stays on while stepping; followStory hands it back', async () => {
  const tl = await make(intrusion(), 'js');
  const steps = tl.steps(), k = steps.findIndex((st, j) => j > 0 && st.hypothesis && st.hypothesis !== 'H3');
  tl.goStep(0);
  tl.setHypothesis('H3');
  assert.equal(tl.view.lensPinned, true);
  tl.goStep(k);
  assert.equal(tl.view.hypothesis, 'H3');
  tl.followStory();
  assert.equal(tl.view.hypothesis, steps[k].hypothesis);
  tl.goStep(k);
  assert.equal(tl.view.lensPinned, false);
  tl.setHypothesis('bogus');
  assert.equal(tl.view.hypothesis, null);
});

test('switching walkthrough keeps the reader near the same evidence', async () => {
  const tl = await make(intrusion(), 'js');
  const k = tl.steps().findIndex((st) => (st.cites || []).some((id) => tl.hyp.find((h) => h.id === 'H2').byEvent.has(tl.store.eventIds.get(id))));
  tl.goStep(k);
  const mine = new Set(tl.steps()[k].cites);
  const land = tl.setStory('hyp:H2');
  assert.ok(land >= 0);
  assert.equal(tl.view.story, 'hyp:H2'); assert.equal(tl.view.hypothesis, 'H2');
  assert.ok(tl.steps()[land].cites.some((id) => mine.has(id)), 'landed on a step sharing evidence');
  assert.deepEqual(tl.cited().map((i) => tl.store.rows[i].id), tl.steps()[land].cites);
  tl.setStory('main');
  assert.equal(tl.view.story, 'main');
  assert.equal(tl.setStory('nope'), -1);
  assert.equal(stepStates(tl, tl.steps(), 'H2').length, tl.steps().length);
});

test('lint flags a step written for a hypothesis that cites nothing the hypothesis addresses', async () => {
  const ds = minimal();
  const h = ds.hypotheses[0], claimed = new Set(h.claims.map((c) => c.event)), free = ds.events.find((e) => e.id && !claimed.has(e.id) && e.t);
  ds.narrative.steps.push({ title: 'Stray', text: 'x', window: ds.narrative.steps[0].window, cites: [free.id], hypothesis: h.id });
  const tl = await make(ds, 'js');
  assert.ok(lintNarrative(tl).some((l) => /cites nothing/.test(l.message)));
});

test('validate warns when a hypothesis makes two claims about one event', () => {
  const ds = minimal(); ds.hypotheses[0].claims.push({ ...ds.hypotheses[0].claims[0] });
  assert.ok(validate(ds).some((p) => p.level === 'warn' && /more than one claim/.test(p.message)));
});

test('append adds, revises and withdraws, and reports what changed', async () => {
  const ds = minimal(), tl = await make(ds, 'js');
  const n = tl.store.n, first = ds.events.find((e) => e.id && e.t), h = ds.hypotheses[0].id;
  tl.select(tl.store.eventIds.get(first.id));
  const view = { ...tl.view };
  const r = tl.append({ events: [{ id: 'zz1', t: first.t, source: first.source, entity: first.entity, kind: first.kind, label: 'late arrival', severity: 3 }],
    edges: [{ from: first.id, to: 'zz1', type: 'causal' }], claims: [{ hypothesis: h, event: 'zz1', stance: 'contradict', weight: 2, note: 'test' }] }, { now: 5 });
  assert.equal(r.added, 1); assert.deepEqual(r.addedIds, ['zz1']);
  assert.equal(tl.store.n, n + 1);
  assert.equal(ds.events.length, n, 'the caller’s dataset is not modified');
  assert.equal(tl.store.rows[tl.view.selected].id, first.id, 'selection follows the event');
  assert.equal(tl.view.t0, view.t0); assert.equal(tl.view.step, view.step);
  const z = tl.store.eventIds.get('zz1');
  assert.deepEqual(tl.freshIdx(), [z]);
  assert.equal(tl.info(z).fresh, true);
  const note = tl.notices();
  assert.equal(note.total, 1);
  assert.deepEqual(note.connected, [z], 'new event is linked to the selection');
  tl.setHypothesis(h);
  assert.equal(tl.notices().hypothesis.contradict, 1);

  // Revision: same id, new time. It is reported as moved and its old position is remembered.
  const was = [tl.store.tMin[z], tl.store.tMax[z]];
  const r2 = tl.append({ events: [{ id: 'zz1', t: tl.store.rows[tl.store.n - 1].t, label: 'late arrival (revised)' }] }, { now: 6 });
  assert.equal(r2.added, 0); assert.deepEqual(r2.revised, ['zz1']);
  const z2 = tl.store.eventIds.get('zz1');
  assert.equal(tl.store.rows[z2].label, 'late arrival (revised)');
  assert.equal(tl.store.rows[z2].revisedAt, 6);
  assert.equal(tl.store.n, n + 1);

  // Withdrawal removes the event with its edges and claims.
  const r3 = tl.append({ withdraw: { events: ['zz1'] } });
  assert.deepEqual(r3.withdrawn, ['zz1']);
  assert.equal(tl.store.n, n);
  assert.ok(r3.conclusions.some((c) => c.kind === 'withdrawn'));
  assert.ok(!tl.hyp.find((x) => x.id === h).byEvent.size || ![...tl.hyp.find((x) => x.id === h).byEvent.keys()].some((i) => tl.store.rows[i].id === 'zz1'));

  tl.acknowledge();
  assert.equal(tl.notices().total, 0); assert.equal(tl.notices().conclusions.length, 0);
  void was;
});

test('append is atomic: a patch that cannot build changes nothing', async () => {
  const ds = minimal(), tl = await make(ds, 'js'), n = tl.store.n, store = tl.store;
  assert.throws(() => tl.append({ events: [{ id: 'bad', t: 'not a time', source: ds.sources[0].id, entity: ds.entities[0].id, label: 'x' }] }));
  assert.equal(tl.store, store); assert.equal(tl.store.n, n); assert.equal(tl.freshIdx().length, 0);
});

test('append reports a new contradiction and an inferred event becoming observed', async () => {
  const ds = minimal(), tl = await make(ds, 'js');
  const dated = ds.events.filter((e) => e.id && e.t), a = dated[0], b = dated[dated.length - 1];
  const r = tl.append({ edges: [{ from: b.id, to: a.id, type: 'before' }] });          // the last event cannot precede the first
  assert.ok(r.conclusions.some((c) => c.kind === 'contradiction' && c.events.includes(a.id)), JSON.stringify(r.conclusions));
  const inf = ds.events.find((e) => e.inferred && e.id);
  if (inf) { const r2 = tl.append({ events: [{ id: inf.id, inferred: false, t: inf.t || a.t }] }); assert.ok(r2.conclusions.some((c) => c.kind === 'confirmed')); }
});

test('replaying a case through append ends in the same timeline as building it at once', async () => {
  for (const sc of scenarios) {
    const ds = sc.build(), full = await make(ds, 'js');
    const { initial, patches } = splitForReplay(ds, { batches: 4 });
    const tl = await make(initial, 'wasm');
    for (const p of patches) tl.append(p, { now: 1 });
    assert.equal(tl.store.n, full.store.n, sc.id);
    for (let i = 0; i < full.store.n; i++) { const id = full.store.rows[i].id; if (id == null) continue; const j = tl.store.eventIds.get(id);
      assert.equal(tl.store.tMin[j], full.store.tMin[i], `${sc.id} ${id}`); assert.equal(tl.store.tMax[j], full.store.tMax[i], `${sc.id} ${id}`); }
    assert.deepEqual(tl.hyp.map((h) => [h.id, h.score]), full.hyp.map((h) => [h.id, h.score]), sc.id);
    assert.equal(tl.stats.conflicts.length, full.stats.conflicts.length, sc.id);
    assert.equal(tl.store.narrative.steps.length, full.store.narrative.steps.length, sc.id);
    assert.equal(tl.gaps.length, full.gaps.length, sc.id);
  }
});
