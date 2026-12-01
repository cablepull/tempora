// Deterministic static export. Same data + same view = byte-identical SVG, suitable for a report
// appendix. Every individually drawn event carries its id, so prose can cite marks by id.
import { buildScene } from '../render/scene.js';
import { LIGHT, gapColor } from '../render/theme.js';
import { ticks, fmtTime, US } from '../core/time.js';
import { fmtTick } from '../render/canvas2d.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = (n) => (Math.round(n * 10) / 10).toString();

export function exportSVG(tl, { width = 1400, theme = LIGHT, title } = {}) {
  const G = 170, AX = 46, LH = 26, s = tl.store, pw = width - G - 10;
  const sc = buildScene(tl, pw), F = sc.FLAG, H = AX + sc.lanes.length * LH + 30;
  const X = (t) => G + ((t - sc.t0) / (sc.t1 - sc.t0)) * pw;
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${H}" viewBox="0 0 ${width} ${H}" font-family="Helvetica, Arial, sans-serif" font-size="10">`,
    `<rect width="${width}" height="${H}" fill="${theme.bg}"/>`,
    `<defs><pattern id="hd" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="${theme.gapDeclared}" stroke-width="1.2"/></pattern>`,
    `<pattern id="hs" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="${theme.gapDetected}" stroke-width="1.2"/></pattern></defs>`,
    `<text x="10" y="16" font-size="13" font-weight="bold" fill="${theme.text}">${esc(title || s.meta.title || 'Timeline')}</text>`,
    `<text x="10" y="30" fill="${theme.dim}">${fmtTime(sc.t0)} to ${fmtTime(sc.t1)} UTC · ${s.n} events · clocks ${s.applySkew ? 'corrected' : 'RAW'}${sc.hidden.shown < sc.hidden.total ? ` · showing ${sc.hidden.shown} of ${sc.hidden.total} events` + (sc.hyp ? `, as ${sc.hyp.id}` : '') : ''}${tl.tiers.correlated !== 1.5 || tl.tiers.direct !== 2.5 ? ` · tier thresholds ${tl.tiers.correlated} and ${tl.tiers.direct}` : ''}</text>`];
  const tk = ticks(sc.t0, sc.t1, 10);
  for (const t of tk.ticks) o.push(`<line x1="${f(X(t))}" y1="${AX}" x2="${f(X(t))}" y2="${H - 24}" stroke="${theme.grid}"/><text x="${f(X(t) + 3)}" y="${H - 10}" fill="${theme.axis}">${fmtTick(t, tk.step)}</text>`);
  const logMax = Math.log(sc.maxBin + 1);
  sc.lanes.forEach((ln, L) => {
    const y = AX + L * LH;
    o.push(`<text x="10" y="${y + LH / 2 + 3}" fill="${theme.text}">${esc(ln.label)}</text><line x1="${G}" y1="${y + LH}" x2="${width - 10}" y2="${y + LH}" stroke="${theme.grid}"/>`);
    if (sc.laneDetail[L]) return;
    for (let b = 0, p = L * sc.bins; b < sc.bins; b++, p++) {
      const v = sc.agg.total[p]; if (!v) continue;
      const hh = Math.max(1, (Math.log(v + 1) / logMax) * (LH - 5));
      o.push(`<rect x="${f(G + b * sc.binPx)}" y="${f(y + LH - 1 - hh)}" width="${f(Math.max(1, sc.binPx - 1))}" height="${f(hh)}" fill="${theme.sev[sc.agg.peak[p]]}" opacity="${sc.agg.peak[p] >= 3 ? 0.95 : 0.55}"><title>${v} events</title></rect>`);
    }
  });
  for (const g of sc.gaps) {
    const xa = Math.max(G, X(g.t0)), xb = Math.min(width - 10, X(g.t1)); if (xb - xa < 1) continue;
    o.push(`<rect x="${f(xa)}" y="${AX + g.lane * LH + 1}" width="${f(xb - xa)}" height="${LH - 2}" fill="${gapColor(theme, g)}" fill-opacity="0.22" stroke="${gapColor(theme, g)}" stroke-dasharray="2 3"><title>${esc(g.reason)}</title></rect>`);
  }
  const rowH = (LH - 6) / sc.maxRows, pos = new Map();
  const mark = (i, cy) => {
    const fl = s.flags[i], xa = Math.max(G, X(s.tMin[i])), xb = Math.min(width - 10, X(s.tMax[i])), xm = (xa + xb) / 2, col = theme.sev[s.sev[i]], r = fl & F.KEY ? 4 : 2.8;
    const id = s.rows[i].id; pos.set(i, [xm, cy]);
    o.push(`<g${id ? ` id="ev-${esc(id)}"` : ''}><title>${esc((id ? id + ': ' : '') + s.rows[i].label)} [${fmtTime(s.tMin[i], US.ms)} to ${fmtTime(s.tMax[i], US.ms)}]</title>`);
    if (xb - xa > 3) o.push(`<rect x="${f(xa)}" y="${f(cy - 3)}" width="${f(xb - xa)}" height="6" fill="${col}" fill-opacity="0.25" stroke="${col}"${fl & (F.INFERRED | F.UNANCHORED) ? ' stroke-dasharray="3 3"' : ''}/>`);
    o.push(fl & F.KEY ? `<path d="M${f(xm)} ${f(cy - r - 1)}l${r + 1} ${r + 1}l${-r - 1} ${r + 1}l${-r - 1} ${-r - 1}z" fill="${fl & F.INFERRED ? theme.bg : col}" stroke="${col}"/>`
      : `<circle cx="${f(xm)}" cy="${f(cy)}" r="${r}" fill="${fl & F.INFERRED ? theme.bg : col}" stroke="${col}"/>`);
    const cl = sc.hyp && sc.hyp.byEvent.get(i), sd = sc.stand.get(i);
    if (cl) { const tr = sd ? sd.tier : null; o.push(`<circle cx="${f(xm)}" cy="${f(cy)}" r="${r + 3.5}" fill="none" stroke="${cl.stance === 'contradict' ? theme.contradict : theme.support}" stroke-width="${tr === 'direct' ? 3.2 : 1.5}"${tr === 'suspected' ? ' stroke-dasharray="1.5 3"' : !tr ? ' stroke-dasharray="1 5"' : ''}/>` + (sd && sd.n >= 2 && tr ? `<text x="${f(xm + r + 6)}" y="${f(cy + r + 8)}" font-weight="bold" fill="${cl.stance === 'contradict' ? theme.contradict : theme.support}">×${sd.n}</text>` : '')); }
    if (sd && sd.supplied) o.push(`<path d="M${f(xm - r - 8)} ${f(cy - r - 8)}h7l-7 7z" fill="${sd.unverified ? 'none' : theme.supplied}" stroke="${theme.supplied}"/>`);
    if (fl & F.CONFLICT) o.push(`<path d="M${f(xm - 5)} ${f(cy - 5)}l10 10m0 -10l-10 10" stroke="${theme.conflict}" stroke-width="1.8"/>`);
    if (sc.cited.has(i) && id) o.push(`<text x="${f(xm + 7)}" y="${f(cy - 5)}" fill="${theme.text}" font-weight="bold">${esc(id)}</text>`);
    o.push('</g>');
  };
  for (let k = 0; k < sc.marks.length; k++) { const i = sc.marks[k]; mark(i, AX + sc.lane[i] * LH + 3 + rowH * (sc.rows[k] + 0.5)); }
  for (const i of sc.pins) mark(i, AX + sc.lane[i] * LH + 6);
  for (const e of sc.edges) {
    const a = pos.get(e.a), b = pos.get(e.b); if (!a || !b) continue;
    const mx = (a[0] + b[0]) / 2;
    o.push(`<path d="M${f(a[0])} ${f(a[1])}C${f(mx)} ${f(a[1])} ${f(mx)} ${f(b[1])} ${f(b[0])} ${f(b[1])}" fill="none" stroke="${e.violated ? theme.conflict : theme.edge}" stroke-opacity="0.6"${e.type === 'causal' ? '' : ' stroke-dasharray="5 3"'}/>`);
  }
  o.push('</svg>');
  return o.join('\n');
}
