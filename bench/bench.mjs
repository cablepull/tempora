// Engine benchmark: same kernels, same data, JS vs WASM. Run: npm run bench [scale ...]
import fs from 'node:fs';
import { Timeline } from '../src/core/timeline.js';
import { buildScene } from '../src/render/scene.js';
import { scenarios } from '../examples/scenarios/index.js';

const wasm = fs.readFileSync(new URL('../dist/tempora.wasm', import.meta.url));
const scales = process.argv.slice(2).map(Number).filter(Boolean);
const med = (f, n = 15) => { for (let i = 0; i < Math.min(n, 12); i++) f();   // warm up the JIT first
  const t = []; for (let i = 0; i < n; i++) { const a = performance.now(); f(); t.push(performance.now() - a); } t.sort((x, y) => x - y); return t[n >> 1]; };

console.log('| events | engine | index build | aggregate, full range | aggregate, 1% window | full frame scene |');
console.log('|---:|---|---:|---:|---:|---:|');
for (const scale of scales.length ? scales : [1, 10]) {
  const ds = scenarios[0].build(7, scale);
  for (const kind of ['js', 'wasm']) {
    const tl = await Timeline.create(ds, { engine: kind, wasm });
    const s = tl.store, [lo, hi] = s.range, cols = tl.engine.c;
    const load = med(() => tl.engine.load(cols), 7);
    const full = med(() => tl.engine.aggregate(lo, hi, 260));
    const mid = (lo + hi) / 2, w = (hi - lo) * 0.005;
    const zoom = med(() => tl.engine.aggregate(mid - w, mid + w, 260));
    tl.fit(); const scene = med(() => buildScene(tl, 1300));
    console.log(`| ${s.n.toLocaleString()} | ${kind} | ${load.toFixed(1)} ms | ${full.toFixed(2)} ms | ${zoom.toFixed(3)} ms | ${scene.toFixed(2)} ms |`);
  }
}
