// The example scenarios are held to the library's own standards.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { make, scenarios } from './helpers.mjs';
import { lintNarrative } from '../src/analysis/narrative.js';
import { exportSVG } from '../src/export/svg.js';

const expected = {
  intrusion: { conflicts: ['e2', 'e3'], rawConflicts: ['b0', 'b1', 'e2', 'e3'], winner: 'H1' },
  supplychain: { conflicts: ['p1', 's7'], rawConflicts: ['d2', 'dB', 'p1', 's7'], winner: 'H1' },
  runway: { conflicts: [], rawConflicts: ['c1', 'p0'], winner: 'H3' },
  gaps: { conflicts: [], rawConflicts: [], winner: 'H1', silences: ['CI runner logs', 'Export bucket access log'] },
};

for (const sc of scenarios) {
  test(`scenario: ${sc.id}`, async (t) => {
    const ds = sc.build(), again = sc.build();
    assert.equal(JSON.stringify(again), JSON.stringify(ds), 'generation is deterministic');
    const tl = await make(ds, 'wasm'), s = tl.store, ids = (a) => a.map((i) => s.rows[i].id).sort();

    await t.test('narrative passes its own lint', () => {
      const bad = lintNarrative(tl).filter((l) => l.level !== 'info');
      assert.deepEqual(bad, []);
    });
    await t.test('contradictions are exactly the planted ones', () => {
      assert.deepEqual(ids(tl.stats.conflicts), expected[sc.id].conflicts);
    });
    await t.test('hypotheses reference real events and rank as designed', () => {
      for (const h of tl.hyp) assert.deepEqual(h.dangling, []);
      const top = [...tl.hyp].sort((a, b) => b.score - a.score)[0];
      assert.equal(top.id, expected[sc.id].winner);
    });
    await t.test('every unanchored event ends up bounded on both sides', () => {
      for (let i = 0; i < s.n; i++) if (s.flags[i] & 2) assert.ok(s.tMin[i] > s.range[0] && s.tMax[i] < s.range[1], s.rows[i].id);
    });
    await t.test('gap detection finds the undeclared silence and nothing else', () => {
      const found = tl.gaps.filter((g) => g.kind === 'detected').map((g) => tl.pivot.lanes[g.lane].label);
      assert.deepEqual(found.sort(), expected[sc.id].silences || (sc.id === 'intrusion' ? ['PROXY01'] : []));
    });
    await t.test('SVG export is deterministic and carries event ids', () => {
      tl.goStep(1); const st = s.narrative.steps[1]; tl.setView(st.window[0], st.window[1]);
      const a = exportSVG(tl), b = exportSVG(tl);
      assert.equal(crypto.createHash('sha256').update(a).digest('hex'), crypto.createHash('sha256').update(b).digest('hex'));
      assert.ok(a.includes(`id="ev-${st.cites[0]}"`));
      tl.leaveStep();
    });
    await t.test('raw clocks produce the contradictions the narrative promises', () => {
      tl.setSkew(false);
      assert.deepEqual(ids(tl.stats.conflicts), expected[sc.id].rawConflicts);
      tl.setSkew(true);
    });
  });
}
