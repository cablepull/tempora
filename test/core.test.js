import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, fmtTime, ticks, US } from '../src/core/time.js';
import { sortIndex } from '../src/engine/js-engine.js';
import { FLAG } from '../src/core/store.js';
import { make, rng } from './helpers.mjs';

test('time: microsecond precision survives parse and format', () => {
  const t = parseTime('2026-03-14T03:31:12.090417Z');
  assert.equal(t, Date.UTC(2026, 2, 14, 3, 31, 12) * 1e3 + 90417);
  assert.equal(fmtTime(t, 1), '2026-03-14 03:31:12.090417');
  assert.equal(fmtTime(t, US.s), '2026-03-14 03:31:12');
  assert.ok(Number.isNaN(parseTime(null)));
  assert.equal(parseTime('2026-01-01T00:00:00+02:00'), Date.UTC(2025, 11, 31, 22) * 1e3);
});

test('time: ticks are ascending and inside the window from microseconds to years', () => {
  const base = parseTime('2026-01-17T21:43:00Z');
  for (const span of [800, 5e6, 3.6e9, 8.64e10 * 20, 8.64e10 * 900]) {
    const { ticks: tk } = ticks(base, base + span, 8);
    assert.ok(tk.length >= 2 && tk.length <= 40, `span ${span}: ${tk.length} ticks`);
    for (let i = 1; i < tk.length; i++) assert.ok(tk[i] > tk[i - 1]);
    assert.ok(tk[0] >= base && tk[tk.length - 1] <= base + span);
  }
});

test('sortIndex: stable, handles negatives, duplicates and infinities', () => {
  const r = rng(5), n = 20000, keys = new Float64Array(n);
  for (let i = 0; i < n; i++) keys[i] = r() < 0.2 ? Math.floor(r() * 50) : (r() - 0.5) * 1e16;
  keys[7] = -Infinity; keys[9] = Infinity; keys[11] = -0; keys[12] = 0;
  const got = sortIndex(keys);
  const want = Uint32Array.from(keys.keys()).sort((a, b) => (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : Object.is(keys[a], -0) && Object.is(keys[b], 0) ? -1 : Object.is(keys[a], 0) && Object.is(keys[b], -0) ? 1 : a - b));
  assert.deepEqual(got, want);
});

const tiny = (over = {}) => ({
  sources: [{ id: 'good', clock: {} }, { id: 'fast', clock: { offsetUs: 60e6, uncertaintyUs: 1e6 }, granularityUs: 1e6 }],
  entities: [{ id: 'h1', type: 'host' }, { id: 'h2', type: 'host' }],
  events: [
    { id: 'a', t: 1000e6, entity: 'h1', source: 'good', sev: 4 },
    { id: 'b', t: 1070e6, entity: 'h2', source: 'fast' },          // true time 1010 s
    { id: 'u', t: null, entity: 'h1', source: 'good', observed: false },
    { id: 'c', t: 1100e6, entity: 'h1', source: 'good' },
  ],
  edges: [{ from: 'a', to: 'u', type: 'before' }, { from: 'u', to: 'c', type: 'before', minGapUs: 5e6 }],
  ...over,
});

test('store: clock correction widens by uncertainty and granularity, and is reversible', async () => {
  const tl = await make(tiny(), 'js'), s = tl.store, b = s.eventIds.get('b');
  assert.equal(s.tMin[b], 1070e6 - 60e6 - 1e6);
  assert.equal(s.tMax[b], 1070e6 - 60e6 + 1e6 + 1e6);
  tl.setSkew(false);
  assert.equal(s.tMin[b], 1070e6);
  tl.setSkew(true); tl.setClockOffset('fast', 0);
  assert.equal(s.tMin[b], 1070e6 - 1e6);
  assert.equal(s.rawMin[b], 1070e6, 'raw timestamps are never modified');
});

test('constraints: an unanchored event is bounded by its neighbours', async () => {
  for (const eng of ['js', 'wasm']) {
    const tl = await make(tiny(), eng), s = tl.store, u = s.eventIds.get('u');
    assert.ok(s.flags[u] & FLAG.UNANCHORED);
    assert.equal(s.tMin[u], 1000e6);
    assert.equal(s.tMax[u], 1100e6 - 5e6);
    assert.equal(tl.stats.conflicts.length, 0);
  }
});

test('constraints: a contradicted edge is quarantined instead of poisoning the chain', async () => {
  const ds = tiny({ edges: [{ from: 'a', to: 'u', type: 'before' }, { from: 'u', to: 'c', type: 'before' }, { from: 'c', to: 'a', type: 'causal' }] });
  const tl = await make(ds, 'js'), s = tl.store;
  assert.deepEqual(tl.stats.conflicts.map((i) => s.rows[i].id).sort(), ['a', 'c']);
  assert.equal(s.tMin[s.eventIds.get('a')], 1000e6, 'the contradicted edge did not move its endpoints');
  assert.ok(s.edges[2].violated && !s.edges[0].violated);
});

test('filter: as-of hides evidence that was not yet known', async () => {
  const ds = tiny(); ds.events[3].learnedAt = 5000e6;
  const tl = await make(ds, 'js');
  tl.setView(0, 2000e6); tl.setFilter({ asOf: 4000e6 });
  const a = tl.engine.aggregate(0, 2000e6, 4);
  assert.equal(a.total.reduce((x, y) => x + y, 0), 3);
});
