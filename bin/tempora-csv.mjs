#!/usr/bin/env node
// Export a case as CSV without a browser or a network connection (ADR 0004).
//   node bin/tempora-csv.mjs case.json [view.json] > case.csv
// view.json is what timeline.viewState() returns, for example
//   { "hypothesis": "H1", "byHand": true, "quiet": { "hide": true, "minTier": "correlated" } }
import fs from 'node:fs';
import { Timeline } from '../src/core/timeline.js';
import { exportCSV } from '../src/export/csv.js';

const [caseFile, viewFile] = process.argv.slice(2);
if (!caseFile) { console.error('usage: tempora-csv.mjs case.json [view.json] > out.csv'); process.exit(2); }
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
const tl = await Timeline.create(JSON.parse(fs.readFileSync(caseFile, 'utf8')), { engine: 'js' });
const errors = tl.issues.filter((p) => p.level === 'error');
if (errors.length) { for (const p of errors) console.error(`${p.path}: ${p.message}`); process.exit(1); }
if (viewFile) tl.applyView(JSON.parse(fs.readFileSync(viewFile, 'utf8')));
process.stdout.write(exportCSV(tl, { version: pkg.version }));
