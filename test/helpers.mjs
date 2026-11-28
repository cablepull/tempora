import fs from 'node:fs';
import { Timeline } from '../src/core/timeline.js';
import { scenarios } from '../examples/scenarios/index.js';
export const wasm = fs.readFileSync(new URL('../dist/tempora.wasm', import.meta.url));
export { scenarios };
export const make = (ds, engine) => Timeline.create(ds, { engine, wasm });
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
