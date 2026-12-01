// 0.4: tiers, corroboration, origin, the quiet view, linchpins and CSV export.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { make, scenarios } from './helpers.mjs';
import { tier, corroboration, tally, distinguishes, linchpins, originOf } from '../src/analysis/standing.js';
import { exportCSV, CSV_COLUMNS, cell, isoMicros } from '../src/export/csv.js';
import { validate } from '../src/analysis/validate.js';

const T = '2026-04-07T09:0';
const base = () => ({
  meta: { title: 'Standing' },
  sources: [{ id: 'edr', name: 'EDR', origin: 'Our acquisition' }, { id: 'fw', name: 'Firewall' }, { id: 'siem', name: 'SIEM', feeds: 'fw' },
    { id: 'csv', name: 'Client export', origin: 'VPN export from client IT', supplied: true }, { id: 'inf', name: 'Inference', kind: 'inference' }],
  entities: [{ id: 'ws7', name: 'ws7' }, { id: 'dc1', name: 'dc1' }],
  events: [
    { id: 'a', entity: 'ws7', source: 'edr', label: 'tool ran', t: T + '1:00Z', sev: 4 },
    { id: 'b', entity: 'ws7', source: 'fw', label: 'flow out', t: T + '1:05Z' },
    { id: 'c', entity: 'ws7', source: 'siem', label: 'same flow, forwarded', t: T + '1:05Z' },
    { id: 'd', entity: 'dc1', source: 'csv', label: 'vpn logon', t: T + '2:00Z' },
    { id: 'e', entity: 'dc1', source: 'inf', label: 'credentials taken', t: null, observed: false, confidence: 0.6, basis: 'x', derivedFrom: ['a'] },
    { id: 'f', entity: 'dc1', source: 'edr', label: 'unrelated', t: T + '3:00Z' },
    { id: 'g', entity: 'dc1', source: 'edr', label: '=cmd|calc', t: T + '4:00Z' },
  ],
  edges: [{ from: 'a', to: 'b', type: 'correlated' }, { from: 'b', to: 'c', type: 'correlated' }, { from: 'a', to: 'e', type: 'before' }, { from: 'e', to: 'd', type: 'before' }],
  hypotheses: [
    { id: 'H1', name: 'Intruder', claims: [{ event: 'a', stance: 'support', weight: 3, note: 'n' }, { event: 'b', stance: 'support', weight: 2 },
      { event: 'd', stance: 'support', weight: 3 }, { event: 'e', stance: 'support', weight: 3 }, { event: 'g', stance: 'support' }] },
    { id: 'H2', name: 'Admin', claims: [{ event: 'a', stance: 'support', weight: 3 }, { event: 'b', stance: 'contradict', weight: 1 }, { event: 'd', stance: 'contradict', weight: 2 }] },
  ],
});
const ix = (tl, id) => tl.store.eventIds.get(id);

test('tier comes from weight times confidence, against movable thresholds', async () => {
  const tl = await make(base(), 'js'), h1 = tl.hyp[0];
  const t = (id) => tier(tl, h1.byEvent.get(ix(tl, id)), ix(tl, id));
  assert.equal(t('a').tier, 'direct'); assert.equal(t('b').tier, 'correlated');
  assert.equal(t('e').tier, 'correlated', 'direct claim on an inferred event at 0.6 scores 1.8');
  assert.match(t('e').why, /confidence/);
  assert.equal(t('g').tier, null, 'no weight, no tier');
  tl.setTiers({ direct: 1.7 });
  assert.equal(t('e').tier, 'direct');
  tl.setTiers({ direct: 0.5 });                       // invalid: must stay above correlated
  assert.equal(tl.tiers.direct, 1.7);
});

test('a claim with no weight scores 0', async () => {
  const tl = await make(base(), 'js');
  assert.ok(Math.abs(tl.hyp[0].score - (3 + 2 + 3 + 3 * 0.6)) < 1e-6);
  const t = tally(tl, 'H1');
  assert.equal(t.unweighted, 1); assert.deepEqual(t.for, { direct: 2, correlated: 2, suspected: 0 });
});

test('corroboration counts independent sources, one hop, and a relay does not add', async () => {
  const tl = await make(base(), 'js');
  assert.equal(corroboration(tl, ix(tl, 'a')).n, 3, 'edr, the firewall it is correlated with, and the inference resting on it');
  assert.equal(corroboration(tl, ix(tl, 'b')).n, 2, 'firewall and edr; the SIEM only relays the firewall');
  assert.equal(corroboration(tl, ix(tl, 'c')).n, 1, 'siem and firewall are one group; edr is two hops away');
  assert.equal(corroboration(tl, ix(tl, 'f')).n, 1);
});

test('origin is a label with a supplied flag, and unverified direct support is counted', async () => {
  const ds = base(), tl = await make(ds, 'js');
  assert.deepEqual(originOf(tl.store, ix(tl, 'd')), { label: 'VPN export from client IT', supplied: true, verified: null, unverified: true });
  assert.equal(originOf(tl.store, ix(tl, 'b')).label, null);
  assert.equal(tally(tl, 'H1').directUnverified, 1);
  assert.deepEqual(tl.store.pivot('origin').lanes.map((l) => l.label).sort(), ['Our acquisition', 'VPN export from client IT', 'origin not stated']);
  ds.hypotheses[0].claims = [{ event: 'd', stance: 'support', weight: 3 }];
  assert.ok(validate(ds).some((p) => p.level === 'warn' && /supplied data that has not been verified/.test(p.message)));
  ds.sources[3].verified = { by: 'MY', how: 'sampled against the concentrator' };
  assert.ok(!validate(ds).some((p) => /supplied data that has not been verified/.test(p.message)));
});

test('validate: feeds loops, bad origin, weights out of range, unweighted claims', () => {
  const ds = base(); ds.sources[1].feeds = 'siem'; ds.sources[0].origin = 3; ds.hypotheses[1].claims[0].weight = 7;
  const p = validate(ds);
  assert.ok(p.some((x) => x.level === 'error' && /feeds loop/.test(x.message)));
  assert.ok(p.some((x) => x.level === 'error' && x.path === 'sources[0].origin'));
  assert.ok(p.some((x) => x.level === 'warn' && /outside 0 to 3/.test(x.message)));
  assert.ok(p.some((x) => x.level === 'info' && /no weight/.test(x.message)));
});

test('the 0.3 examples gain no errors or warnings', async () => {
  const all = [...scenarios.map((s) => s.build()), JSON.parse(fs.readFileSync(new URL('../examples/minimal.json', import.meta.url)))];
  for (const ds of all) assert.deepEqual(validate(ds).filter((p) => p.level !== 'info'), [], ds.meta.title);
});

test('the view hides only for a hypothesis chosen by hand, and keeps what must stay', async () => {
  const tl = await make(base(), 'js'), ids = () => [...Array(tl.store.n).keys()].filter((i) => !tl.mask || tl.mask[i]).map((i) => tl.store.rows[i].id).sort();
  assert.equal(tl.relevantSet(), null); assert.equal(tl.hidden().shown, 7);
  tl.setHypothesis('H1', { pin: false });              // as a walkthrough step would
  assert.equal(tl.hiding, false);
  tl.setHypothesis('H1');                              // by hand
  assert.equal(tl.hiding, true);
  assert.deepEqual(ids(), ['a', 'b', 'd', 'e'], 'unrelated f and the unweighted g are hidden');
  assert.deepEqual(tl.hidden(), { shown: 4, total: 7, hiding: true });
  assert.equal(tl.pivot.shown, 2);
  tl.setQuiet({ minTier: 'direct' });
  assert.deepEqual(ids(), ['a', 'd']);
  tl.setQuiet({ minTier: 'suspected', minSources: 2 });
  assert.deepEqual(ids(), ['a', 'b', 'e']);
  tl.setQuiet({ minSources: 1 });
  tl.setHypothesis('H2');
  assert.deepEqual(ids(), ['a', 'b', 'd'], 'claims against H2 stay');
  tl.setQuiet({ minTier: 'direct' });
  assert.deepEqual(ids(), ['a', 'b', 'd'], 'claims against are never hidden by the strength threshold');
  tl.setQuiet({ minTier: 'suspected', undistinguishing: true });
  assert.deepEqual(ids(), ['b', 'd'], 'a is scored alike by both hypotheses');
  tl.setQuiet({ hide: false });
  assert.equal(tl.hiding, false); assert.equal(tl.mask, null);
  tl.setQuiet({ hide: true, undistinguishing: false }); tl.setHypothesis(null);
  assert.equal(tl.hiding, false);
});

test('a step can ask for hiding; a selection brings its links back; choices stay set', async () => {
  const ds = base(); ds.narrative = { steps: [{ title: 's', text: 't', window: [T + '0:00Z', T + '5:00Z'], cites: ['f'], hypothesis: 'H1', quiet: 'remove' },
    { title: 's2', text: 't', window: [T + '0:00Z', T + '5:00Z'], cites: ['a'], hypothesis: 'H2' }] };
  const tl = await make(ds, 'js'), shown = (id) => !tl.mask || !!tl.mask[ix(tl, id)];
  tl.goStep(0);
  assert.equal(tl.hiding, true); assert.ok(shown('f'), 'cited events stay'); assert.ok(!shown('g'));
  tl.goStep(1);
  assert.equal(tl.hiding, false, 'a hypothesis set by a step hides nothing');
  tl.setHypothesis('H1'); tl.goStep(0); tl.goStep(1);
  assert.equal(tl.view.hypothesis, 'H1'); assert.equal(tl.hiding, true);
  tl.leaveStep();
  assert.equal(tl.view.hypothesis, 'H1'); assert.equal(tl.hiding, true, 'still set after leaving the walkthrough');
  assert.ok(!shown('c'));
  tl.select(ix(tl, 'b'));
  assert.ok(shown('c'), 'what the selection is linked to is shown');
});

test('distinguishing evidence and linchpins', async () => {
  const tl = await make(base(), 'js');
  assert.equal(distinguishes(tl, ix(tl, 'a')).distinguishes, false);
  assert.equal(distinguishes(tl, ix(tl, 'd')).distinguishes, true);
  assert.equal(distinguishes(tl, ix(tl, 'f')), null);
  const ds = base(); ds.hypotheses = [{ id: 'H1', name: 'x', claims: [{ event: 'd', stance: 'support', weight: 3 }] }, { id: 'H2', name: 'y', claims: [{ event: 'a', stance: 'support', weight: 2 }] }];
  const t2 = await make(ds, 'js'), l = linchpins(t2);
  assert.equal(l.leader, 'H1'); assert.equal(l.events.get(ix(t2, 'd')), 'H2'); assert.equal(l.withoutSupplied, 'H2');
  t2.setHypothesis('H2');
  assert.ok(t2.mask[ix(t2, 'd')], 'a linchpin is never hidden');
});

test('append reports a change of standing', async () => {
  const tl = await make(base(), 'js');
  const r = tl.append({ claims: [{ hypothesis: 'H1', event: 'b', stance: 'support', weight: 3 }], sources: [{ id: 'csv', verified: { by: 'MY', how: 'sampled' } }] });
  const msgs = r.conclusions.filter((c) => c.kind === 'standing').map((c) => c.message);
  assert.ok(msgs.some((m) => /b for H1: correlated to direct/.test(m)), msgs.join('|'));
  assert.ok(msgs.some((m) => /Client export is now verified/.test(m)));
  tl.setHypothesis('H1'); tl.setQuiet({ minTier: 'direct' });
  tl.append({ events: [{ id: 'z', entity: 'dc1', source: 'edr', label: 'new, unrelated', t: T + '4:30Z' }] });
  assert.equal(tl.notices().hiddenNew, 1);
});

test('CSV: one file, typed rows, three times, neutralised formulas, reproducible from a view', async () => {
  const tl = await make(base(), 'js');
  const all = exportCSV(tl, { now: 0 }), lines = all.slice(1).split('\r\n');
  assert.equal(all.charCodeAt(0), 0xfeff); assert.equal(lines[0], CSV_COLUMNS.join(','));
  const type = (k) => lines.filter((l) => l.startsWith(k + ',')).length;
  assert.equal(type('event'), 7); assert.equal(type('link'), 5, 'four edges and one provenance link'); assert.equal(type('claim'), 8);
  assert.ok(lines.some((l) => l.includes("'=cmd|calc")), 'a cell that would run as a formula is made inert');
  assert.ok(all.includes('2026-04-07T09:01:00.000000Z'));
  assert.equal(cell('a,"b"'), '"a,""b"""'); assert.equal(cell(-5), '-5'); assert.equal(cell('-5'), "'-5");
  assert.equal(isoMicros(1775552769870123), '2026-04-07T09:06:09.870123Z');
  const view = { hypothesis: 'H1', byHand: true, quiet: { hide: true, minTier: 'direct' } };
  tl.applyView(view);
  const csv = exportCSV(tl, { now: 0 }), ev = csv.split('\r\n').filter((l) => l.startsWith('event,'));
  assert.deepEqual(ev.map((l) => l.split(',')[1]), ['a', 'd']);
  assert.ok(ev[0].includes('"supports H1, direct"'));
  assert.ok(csv.includes('events_exported,2') && csv.includes('events_in_case,7'));
  const again = await make(base(), 'js'); again.applyView(tl.viewState());
  assert.equal(exportCSV(again, { now: 0 }), csv, 'same case and same view give the same file');
  fs.writeFileSync('/tmp/tp-case.json', JSON.stringify(base())); fs.writeFileSync('/tmp/tp-view.json', JSON.stringify(view));
  const cli = execFileSync('node', ['bin/tempora-csv.mjs', '/tmp/tp-case.json', '/tmp/tp-view.json'], { encoding: 'utf8' });
  assert.deepEqual(cli.split('\r\n').filter((l) => l.startsWith('event,')), ev, 'the command-line tool gives the same rows');
});

test('hiding gives the same mask in both engines', async () => {
  const ds = scenarios.find((s) => s.id === 'intrusion').build(), a = await make(ds, 'js'), b = await make(ds, 'wasm');
  for (const tl of [a, b]) tl.setHypothesis('H1');
  assert.ok(a.hidden().shown < 100 && a.hidden().shown > 5);
  assert.deepEqual(a.hidden(), b.hidden()); assert.deepEqual([...a.mask], [...b.mask]); assert.equal(a.pivot.shown, b.pivot.shown);
});

test('the gaps example exercises standing: a relay, supplied data, a linchpin, undistinguishing evidence, a cleared asset', async () => {
  const ds = scenarios.find((s) => s.id === 'gaps').build(), tl = await make(ds, 'js'), i = (id) => tl.store.eventIds.get(id);
  assert.equal(linchpins(tl).leader, 'H1'); assert.equal(linchpins(tl).events.get(i('a2')), 'H4');
  assert.equal(corroboration(tl, i('e1')).n, 2, 'flow and billing; the SIEM relays the flow logs');
  assert.equal(corroboration(tl, i('e3')).n, 3);
  assert.equal(distinguishes(tl, i('b8')).distinguishes, false);
  assert.deepEqual(originOf(tl.store, i('a0')), { label: 'Message trace emailed by client IT', supplied: true, verified: null, unverified: true });
  assert.ok(originOf(tl.store, i('e8')).verified);
  assert.equal(tally(tl, 'H3').unweighted, 1);
  tl.goStep(11);
  assert.equal(tl.hiding, true, 'the last step asks for the hidden view');
  assert.ok(tl.hidden().shown < 30);
  assert.equal(ds.entities.find((e) => e.id === 'bastion-2 (standby)').claims[0].stance, 'contradict');
  assert.ok(ds.entities.filter((e) => e.claims).length >= 12 && ds.meta.incidentWindow.length === 2);
});
