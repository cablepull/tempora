// 0.5: scopes, asset assessment, drilling, and assets in the export.
import test from 'node:test';
import assert from 'node:assert/strict';
import { make, scenarios } from './helpers.mjs';
import { statusFrom, incidentWindow, readingList } from '../src/analysis/assets.js';
import { exportCSV } from '../src/export/csv.js';
import { validate } from '../src/analysis/validate.js';

const T = '2026-04-07T';
const base = () => ({
  meta: { title: 'Assets', incidentWindow: [T + '09:00:00Z', T + '12:00:00Z'] },
  sources: [{ id: 'edr', name: 'EDR' }, { id: 'fw', name: 'Firewall', covers: ['quiet'] }, { id: 'old', name: 'Old log' }],
  entities: [
    { id: 'ws7', name: 'ws7', scope: 'Office', claims: [{ event: 'a', stance: 'support', weight: 3, note: 'tool ran' }, { event: 'b', stance: 'support', weight: 2 }] },
    { id: 'ws8', name: 'ws8', scope: 'Office', claims: [{ event: 'c', stance: 'support', weight: 2 }, { event: 'd', stance: 'contradict', weight: 3, note: 'clean image' }] },
    { id: 'ws9', name: 'ws9', scope: 'Office', claims: [{ event: 'e', stance: 'support', weight: 1 }, { event: 'f', stance: 'contradict', weight: 3 }] },
    { id: 'quiet', name: 'quiet', scope: 'Servers' }, { id: 'blind', name: 'blind', scope: 'Servers' }, { id: 'unseen', name: 'unseen' }, { id: 'stale', name: 'stale' },
  ],
  events: [
    { id: 'a', entity: 'ws7', source: 'edr', label: 'tool', t: T + '09:10:00Z', sev: 4 }, { id: 'b', entity: 'ws7', source: 'fw', label: 'flow', t: T + '09:05:00Z' },
    { id: 'c', entity: 'ws8', source: 'edr', label: 'odd logon', t: T + '10:00:00Z' }, { id: 'd', entity: 'ws8', source: 'edr', label: 'clean image', t: T + '11:00:00Z' },
    { id: 'e', entity: 'ws9', source: 'edr', label: 'hint', t: T + '10:30:00Z' }, { id: 'f', entity: 'ws9', source: 'edr', label: 'sweep', t: T + '11:30:00Z' },
    { id: 'g', entity: 'blind', source: 'old', label: 'heartbeat', t: T + '08:00:00Z' }, { id: 'h', entity: 'blind', source: 'old', label: 'heartbeat', t: T + '13:00:00Z' },
    { id: 'k', entity: 'stale', source: 'edr', label: 'last seen', t: T + '07:00:00Z' },
  ],
  gaps: [{ source: 'old', t0: T + '09:30:00Z', t1: T + '10:30:00Z', cause: 'outage', reason: 'collector down' }],
  hypotheses: [{ id: 'H1', name: 'x', claims: [{ event: 'a', stance: 'support', weight: 3 }] }],
  narrative: { steps: [{ title: 'one', text: 't', window: [T + '09:00:00Z', T + '09:30:00Z'], cites: ['a'], hypothesis: 'H1' }, { title: 'two', text: 't', window: [T + '09:30:00Z', T + '12:00:00Z'], cites: ['c'] }] },
});
const st = (tl, id) => tl.scopes().assess.get(tl.store.entities.idx(id));

test('the status rule covers every combination', () => {
  const R = { none: 0, suspected: 1, correlated: 2, direct: 3 }, rule = (f, a, cov = true) => statusFrom(R[f], R[a], cov);
  assert.equal(rule('direct', 'direct'), 'disputed'); assert.equal(rule('direct', 'correlated'), 'confirmed'); assert.equal(rule('direct', 'none'), 'confirmed');
  assert.equal(rule('correlated', 'direct'), 'disputed'); assert.equal(rule('correlated', 'correlated'), 'disputed'); assert.equal(rule('correlated', 'suspected'), 'likely');
  assert.equal(rule('suspected', 'direct'), 'cleared'); assert.equal(rule('suspected', 'correlated'), 'suspected'); assert.equal(rule('suspected', 'none'), 'suspected');
  assert.equal(rule('none', 'direct'), 'cleared'); assert.equal(rule('none', 'correlated'), 'no-evidence'); assert.equal(rule('none', 'none', false), 'not-assessable');
});

test('assets are assessed from claims on the entity, with coverage and a start time', async () => {
  const tl = await make(base(), 'js');
  assert.equal(st(tl, 'ws7').status, 'confirmed'); assert.equal(st(tl, 'ws7').since, tl.store.tMin[tl.store.eventIds.get('b')], 'earliest support at correlated or above');
  assert.equal(st(tl, 'ws8').status, 'disputed'); assert.equal(st(tl, 'ws9').status, 'cleared');
  assert.equal(st(tl, 'quiet').status, 'no-evidence', 'declared coverage, no gap');
  assert.equal(st(tl, 'blind').status, 'not-assessable', 'its only source has a gap in the window'); assert.equal(st(tl, 'blind').gaps.length, 1);
  assert.equal(st(tl, 'unseen').status, 'not-assessable'); assert.equal(st(tl, 'unseen').coverage, 'none');
  assert.equal(st(tl, 'stale').coverage, 'none', 'a source that saw it only before the window is not watching it');
  assert.deepEqual(incidentWindow(tl).assumed, false);
  const ds = base(); delete ds.meta.incidentWindow; const t2 = await make(ds, 'js');
  assert.equal(incidentWindow(t2).assumed, true);
  assert.equal(st(t2, 'blind').status, 'not-assessable');
  assert.ok(validate(ds).some((p) => p.level === 'info' && p.path === 'meta.incidentWindow'));
});

test('claims are indexed by event across hypotheses and assets', async () => {
  const tl = await make(base(), 'js'), on = tl.store.claimsByEvent.get(tl.store.eventIds.get('a'));
  assert.deepEqual(on.map((x) => x.kind + ':' + x.id).sort(), ['asset:ws7', 'hypothesis:H1']);
});

test('an asset or a group is a lens: it hides, tallies and has a walkthrough made on demand', async () => {
  const tl = await make(base(), 'js');
  assert.equal(tl.stories.length, 2, 'no asset stories are built up front');
  tl.setHypothesis('asset:ws8');
  assert.equal(tl.hiding, true); assert.deepEqual(tl.hidden(), { shown: 2, total: 9, hiding: true });
  const g = tl.lens('group:Office');
  assert.equal(g.worst, 'confirmed'); assert.deepEqual(g.counts, { confirmed: 1, disputed: 1, cleared: 1 }); assert.equal(g.byEvent.size, 6);
  const story = tl.storyById('hyp:asset:ws7');
  assert.ok(story.generated && story.steps.at(-1).closing); assert.match(story.name, /Is ws7 compromised\?/); assert.match(story.steps.at(-1).text, /Confirmed compromised since/);
  assert.equal(tl.lens('asset:quiet'), null, 'no claims, no lens'); assert.equal(tl.storyById('hyp:asset:nope'), null);
});

test('drilling pushes and pops exactly, and lands on shared evidence', async () => {
  const tl = await make(base(), 'js');
  tl.goStep(0); tl.setView(tl.view.t0 + 5, tl.view.t1 - 5); const before = { ...tl.view };
  assert.equal(tl.pushScope({ kind: 'group', id: 'Office' }), true);
  assert.deepEqual(tl.scope(), { kind: 'group', id: 'Office' }); assert.equal(tl.view.hypothesis, 'group:Office'); assert.equal(tl.hiding, true);
  assert.ok(tl.steps()[tl.view.step].cites.includes('a'), 'landed on the step sharing evidence with the case step');
  tl.pushScope({ kind: 'asset', id: 'ws8' });
  assert.deepEqual(tl.scopePath().map((p) => p.label), ['Assets', 'Office', 'ws8']); assert.equal(tl.scopeStack.length, 2);
  assert.equal(tl.pushScope({ kind: 'asset', id: 'nope' }), false);
  tl.pushScope({ kind: 'asset', id: 'quiet' });             // an asset with no claims can still be opened
  assert.equal(tl.view.hypothesis, null); assert.equal(tl.hiding, false);
  tl.popScope(); tl.popScope();
  assert.deepEqual(tl.scope(), { kind: 'group', id: 'Office' });
  tl.popScope();
  for (const k of ['story', 'step', 'hypothesis', 'lensPinned', 'selected', 't0', 't1']) assert.equal(tl.view[k], before[k], k);
  assert.equal(tl.scope().kind, 'case'); assert.equal(tl.popScope(), false);
  tl.pushScope({ kind: 'group', id: 'Office' }); tl.pushScope({ kind: 'asset', id: 'ws7' }); tl.setScope({ kind: 'case' });
  assert.equal(tl.scope().kind, 'case'); assert.equal(tl.scopeStack.length, 0);
});

test('append: an asset claim changes its status and is reported', async () => {
  const tl = await make(base(), 'js');
  const r = tl.append({ claims: [{ entity: 'ws8', event: 'd', stance: 'contradict', weight: 1, note: 'image was partial' }] });
  assert.equal(st(tl, 'ws8').status, 'likely');
  assert.ok(r.conclusions.some((c) => c.kind === 'asset' && /ws8: disputed to likely/.test(c.message)), JSON.stringify(r.conclusions));
});

test('validate: asset claims and their metadata', () => {
  const ds = base(); ds.entities[0].claims.push({ event: 'zz', stance: 'maybe', weight: 9 }); ds.events[0].bearsOn = 'ws7'; ds.sources[1].covers = ['nope']; ds.meta.incidentWindow = ['x'];
  const p = validate(ds), has = (re) => p.some((x) => re.test(x.path + ' ' + x.message));
  assert.ok(has(/unknown event "zz"/) && has(/stance must be/) && has(/outside 0 to 3/) && has(/written on the entity/) && has(/covers unknown entity/) && has(/meta\.incidentWindow is \[start, end\]/));
  assert.deepEqual(validate(base()).filter((x) => x.level !== 'info'), []);
});

test('CSV carries assets and their claims, narrowed to the scope', async () => {
  const tl = await make(base(), 'js'), rows = (t, k) => t.split('\r\n').filter((l) => l.startsWith(k + ','));
  const all = exportCSV(tl, { now: 0 });
  assert.equal(rows(all, 'asset').length, 7); assert.ok(all.includes('incident_window,2026-04-07T09:00:00.000000Z to 2026-04-07T12:00:00.000000Z'));
  assert.equal(rows(all, 'claim').filter((l) => l.includes('asset:')).length, 6);
  assert.ok(all.indexOf('incident_window') < all.indexOf('\r\nevent,'), 'view rows come first');
  tl.pushScope({ kind: 'asset', id: 'ws7' });
  const one = exportCSV(tl, { now: 0 });
  assert.equal(rows(one, 'asset').length, 1); assert.equal(rows(one, 'event').length, 2); assert.ok(one.includes('scope,Assets > Office > ws7'));
});

test('the gaps example assesses its assets as designed', async () => {
  const tl = await make(scenarios.find((s) => s.id === 'gaps').build(), 'js'), by = (id) => st(tl, id).status;
  assert.equal(by('bastion-1'), 'confirmed'); assert.equal(by('bastion-2 (standby)'), 'cleared'); assert.equal(by('Cluster API'), 'likely');
  assert.equal(by('node-b'), 'suspected'); assert.equal(by('203.0.113.9 (unknown host)'), 'not-assessable');
  assert.equal([...tl.scopes().lenses.values()].filter((l) => l.kind === 'group').length, 5);
});

// ---- 0.6: reading through -------------------------------------------------------------------
test('every claim at a scope appears in that scope\u2019s story, and a group names each of its assets', async () => {
  for (const ds of [base(), scenarios.find((x) => x.id === 'gaps').build()]) {
    const tl = await make(ds, 'js');
    for (const lens of tl.scopes().lenses.values()) {
      const story = tl.storyById('hyp:' + lens.id), cited = new Set(story.steps.flatMap((x) => x.cites));
      for (const i of lens.byEvent.keys()) assert.ok(cited.has(tl.store.rows[i].id), `${lens.id} story misses ${tl.store.rows[i].id}`);
      if (lens.kind === 'group') { const named = story.steps.find((x) => x.children); assert.deepEqual([...named.children].sort(), lens.members.map((a) => a.entity.id).sort()); for (const a of lens.members) assert.ok(named.text.includes(a.entity.name || a.entity.id)); }
    }
  }
});

test('reading through visits the case, then groups and their assets in order of compromise, skipping what has nothing to say', async () => {
  const tl = await make(base(), 'js'), r = tl.reading(), order = []; let last = '';
  for (const it of r.items) { const k = it.scope.kind + ':' + (it.scope.id || ''); if (k !== last) { order.push(k); last = k; } }
  assert.deepEqual(order, ['case:', 'group:Office', 'asset:ws7', 'asset:ws8', 'asset:ws9', 'group:Servers', 'asset:blind', 'asset:unseen', 'asset:stale']);
  assert.equal(r.skipped, 1, 'quiet has no evidence and was watched');
  tl.setReadOrder('worst');
  assert.equal(tl.reading().items.find((it) => it.scope.kind === 'asset').scope.id, 'ws7');
  tl.setReadOrder('earliest');
  tl.goStep(0); const seen = [tl.readIndex()]; let it;
  while ((it = tl.readStep(1))) seen.push(tl.readIndex());
  assert.deepEqual(seen, r.items.map((_, k) => k), 'Next visits every item once, in order');
  assert.deepEqual(tl.progress(), { read: r.items.length, total: r.items.length, skipped: 1 });
  assert.equal(tl.readStep(1), null);
  assert.equal(tl.scope().id, 'stale'); assert.equal(tl.view.hypothesis, null, 'an asset with no claims is a page with no lens');
  while (tl.readStep(-1)); assert.equal(tl.scope().kind, 'case'); assert.equal(tl.view.step, 0);
});

test('crossing into an asset while reading keeps the breadcrumb and Back', async () => {
  const tl = await make(base(), 'js'); tl.goStep(1);
  tl.readStep(1); assert.deepEqual(tl.scope(), { kind: 'group', id: 'Office' });
  while (tl.scope().kind !== 'asset') tl.readStep(1);
  assert.deepEqual(tl.scopePath().map((p) => p.label), ['Assets', 'Office', 'ws7']); assert.equal(tl.hiding, true);
  assert.equal(tl.popScope(), true); assert.deepEqual(tl.scope(), { kind: 'group', id: 'Office' });
  const p = tl.progress({ kind: 'group', id: 'Office' }); assert.ok(p.read >= 1 && p.read < p.total);
  assert.ok(readingList(tl).items.length === tl.reading().items.length);
});

test('lanes can follow the order of compromise, and going back restores the lane grouping', async () => {
  const tl = await make(base(), 'js');
  tl.setPivot('spread');
  assert.deepEqual(tl.pivot.lanes.map((l) => l.key).slice(0, 2), ['ws7', 'ws8']); assert.equal(tl.pivot.lanes[0].group, '1 compromised, in order');
  tl.setPivot('source'); tl.pushScope({ kind: 'asset', id: 'ws7' }); tl.setPivot('entity'); tl.popScope();
  assert.equal(tl.view.pivot, 'source');
});
