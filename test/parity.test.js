// The WASM engine must reproduce the JavaScript reference engine bit for bit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { make, scenarios, rng } from './helpers.mjs';
import { buildScene } from '../src/render/scene.js';

for (const sc of scenarios) {
  test(`parity: ${sc.id}`, async () => {
    const ds = sc.build();
    const a = await make(ds, 'js'), b = await make(ds, 'wasm');
    assert.equal(a.engine.name, 'js'); assert.equal(b.engine.name, 'wasm');
    assert.deepEqual(b.engine.order, a.engine.order, 'sort order');
    assert.deepEqual(b.store.tMin, a.store.tMin, 'solved tMin'); assert.deepEqual(b.store.tMax, a.store.tMax, 'solved tMax');
    assert.deepEqual(b.stats, a.stats);
    const r = rng(99), [lo, hi] = a.store.range;
    for (let k = 0; k < 40; k++) {
      const span = (hi - lo) * Math.pow(10, -r() * 6), t0 = lo + r() * (hi - lo - span), bins = 1 + Math.floor(r() * 400);
      if (k % 5 === 0) { const m = new Uint8Array(a.store.n); for (let i = 0; i < m.length; i++) m[i] = r() < 0.7 ? 1 : 0; a.engine.setMask(m); b.engine.setMask(m); }
      const x = a.engine.aggregate(t0, t0 + span, bins), y = b.engine.aggregate(t0, t0 + span, bins);
      assert.deepEqual(y.total, x.total); assert.deepEqual(y.inferred, x.inferred); assert.deepEqual(y.peak, x.peak);
      const detail = new Uint8Array(a.pivot.lanes.length); for (let i = 0; i < detail.length; i++) detail[i] = r() < 0.6 ? 1 : 0;
      const qa = a.engine.query(t0, t0 + span, detail, 5000), qb = b.engine.query(t0, t0 + span, detail, 5000);
      assert.equal(qb.count, qa.count); assert.deepEqual(qb.idx, qa.idx);
      const idx = Uint32Array.from(Array.from(qa.idx).sort((p, q) => a.store.tMin[p] - a.store.tMin[q] || p - q));
      assert.deepEqual(b.engine.pack(idx, span / 300, 3), a.engine.pack(idx, span / 300, 3));
    }
    a.engine.setMask(null); b.engine.setMask(null);
    for (const pivot of ['source', 'kind', 'group', 'entity']) {
      a.setPivot(pivot); b.setPivot(pivot);
      const sa = buildScene(a, 1300), sb = buildScene(b, 1300);
      assert.deepEqual(sb.marks, sa.marks); assert.deepEqual(sb.rows, sa.rows); assert.deepEqual(sb.agg.total, sa.agg.total); assert.deepEqual(sb.pins, sa.pins);
    }
  });
}
