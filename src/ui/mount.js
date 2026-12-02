// One-call setup for a page: validate, build, mount the viewer, and show every problem found.
// This is the entry point to give to a code generator, because there is almost nothing to get
// wrong:
//
//   import { mount } from '<base>/src/index.js';
//   await mount('#app', dataset);
//
// The WASM engine is located relative to this module and is optional; if it cannot be fetched or
// compiled, the JavaScript engine is used with identical results.
import { Timeline } from '../core/timeline.js';
import { mountViewer } from './viewer.js';
import { validate } from '../analysis/validate.js';
import { lintNarrative } from '../analysis/narrative.js';

const BOX = 'font:13px/1.5 ui-sans-serif,system-ui,sans-serif;padding:8px 12px;white-space:pre-wrap;max-height:30%;overflow:auto;flex:none;';

/**
 * @param {string|HTMLElement} target  element or selector; it must have a height
 * @param {object} dataset
 * @param {{mode?:'2d'|'3d', engine?:'auto'|'js'|'wasm', wasm?:any, quiet?:boolean}} opts
 * @returns {Promise<{timeline, viewer, problems: {level,path,message}[]}>}
 */
export async function mount(target, dataset, opts = {}) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) throw new Error(`tempora: mount target ${JSON.stringify(target)} not found`);
  el.style.display = 'flex'; el.style.flexDirection = 'column';
  const banner = document.createElement('div'), host = document.createElement('div');
  host.style.cssText = 'flex:1;min-height:0'; el.replaceChildren(banner, host);
  const show = (items, fatal) => {
    const errs = items.filter((p) => p.level === 'error'), warns = items.filter((p) => p.level === 'warn');
    if (opts.quiet || (!errs.length && !warns.length && !fatal)) { banner.style.display = 'none'; return; }
    banner.style.cssText = BOX + `background:${errs.length || fatal ? '#f0524f' : '#e0b34a'};color:${errs.length || fatal ? '#fff' : '#1b1300'}`;
    banner.textContent = (fatal ? 'tempora could not build this timeline: ' + fatal + '\n' : '')
      + `${errs.length} error(s), ${warns.length} warning(s) in the dataset. Fix these before relying on the timeline.\n`
      + [...errs, ...warns].slice(0, 40).map((p) => `${p.level.toUpperCase()}  ${p.path ? p.path + ': ' : ''}${p.message}`).join('\n');
  };
  const problems = validate(dataset);
  let wasm = opts.wasm;
  if (wasm === undefined && opts.engine !== 'js') {
    wasm = await fetch(new URL('../../dist/tempora.wasm', import.meta.url)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  }
  let timeline;
  try { timeline = await Timeline.create(dataset, { engine: opts.engine || 'auto', wasm }); }
  catch (e) { show(problems, e.message); throw e; }
  for (const l of lintNarrative(timeline)) if (l.level !== 'info') problems.push({ level: l.level, path: l.step >= 0 ? `narrative.steps[${l.step}]` : 'narrative', message: l.message });
  show(problems);
  const viewer = mountViewer(host, timeline, { mode: opts.mode, notify: opts.notify, narrative: opts.narrative });
  return { timeline, viewer, problems };
}
