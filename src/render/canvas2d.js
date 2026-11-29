// Canvas 2D renderer. Draws a scene (see scene.js); owns no data and no analysis.
import { buildScene } from './scene.js';
import { DARK, gapColor, gapLabel } from './theme.js';
import { ticks, fmtTime, US } from '../core/time.js';

const GUTTER = 168, AXIS = 30, LANE = 30, GROUP_GAP = 8;

export class Canvas2DRenderer {
  constructor(canvas, tl, opts = {}) {
    this.canvas = canvas; this.tl = tl; this.theme = opts.theme || DARK; this.ctx = canvas.getContext('2d');
    this.scrollY = 0; this.hits = []; this.raf = 0; this.lastMs = 0; this.enabled = true;
    this.off = tl.on(() => this.invalidate());
    this.ro = new ResizeObserver(() => this.invalidate()); this.ro.observe(canvas);
    this.invalidate();
  }
  destroy() { this.off(); this.ro.disconnect(); cancelAnimationFrame(this.raf); }
  invalidate() { if (!this.raf && this.enabled) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }

  get plotW() { return Math.max(50, this.canvas.clientWidth - GUTTER); }
  x(t) { const { t0, t1 } = this.tl.view; return GUTTER + ((t - t0) / (t1 - t0)) * this.plotW; }
  timeAt(px) { const { t0, t1 } = this.tl.view; return t0 + ((px - GUTTER) / this.plotW) * (t1 - t0); }

  layout(sc) {
    const y = new Float64Array(sc.lanes.length); let cur = AXIS + 4, prev = null;
    for (let L = 0; L < sc.lanes.length; L++) {
      if (sc.lanes[L].group !== prev) { if (prev !== null) cur += GROUP_GAP; prev = sc.lanes[L].group; }
      y[L] = cur; cur += LANE;
    }
    this.contentH = cur + 30; return y;
  }

  draw() {
    const t0f = performance.now();
    const c = this.canvas, dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = this.ctx, th = this.theme, tl = this.tl, s = tl.store;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sc = this.scene = buildScene(tl, this.plotW);
    const ly = this.laneY = this.layout(sc);
    this.scrollY = Math.max(0, Math.min(this.scrollY, this.contentH - H));
    const oy = -this.scrollY, F = sc.FLAG;
    const X = (t) => this.x(t);
    this.hits = [];

    g.fillStyle = th.bg; g.fillRect(0, 0, W, H);
    g.font = '11px ui-sans-serif, system-ui, sans-serif'; g.textBaseline = 'middle';

    // lanes and grid
    const tk = ticks(sc.t0, sc.t1, Math.max(3, Math.floor(this.plotW / 130)));
    for (let L = 0; L < sc.lanes.length; L++) {
      const y = ly[L] + oy; if (y > H || y + LANE < AXIS) continue;
      if (L & 1) { g.fillStyle = th.laneAlt; g.fillRect(GUTTER, y, this.plotW, LANE); }
    }
    g.strokeStyle = th.grid; g.lineWidth = 1; g.beginPath();
    for (const t of tk.ticks) { const x = Math.round(X(t)) + 0.5; g.moveTo(x, AXIS); g.lineTo(x, H); }
    g.stroke();

    g.save(); g.beginPath(); g.rect(GUTTER, AXIS, this.plotW, H - AXIS); g.clip();

    // coverage gaps: absence of evidence, hatched
    for (const gap of sc.gaps) {
      const y = ly[gap.lane] + oy; if (y > H || y + LANE < AXIS) continue;
      const xa = Math.max(GUTTER, X(gap.t0)), xb = Math.min(W, X(gap.t1)); if (xb - xa < 1) continue;
      const col = gapColor(th, gap);
      g.save(); g.beginPath(); g.rect(xa, y + 1, xb - xa, LANE - 2); g.clip();
      g.globalAlpha = 0.13; g.fillStyle = col; g.fillRect(xa, y, xb - xa, LANE);
      g.globalAlpha = 0.55; g.strokeStyle = col; g.lineWidth = 1; g.beginPath();
      for (let hx = xa - LANE; hx < xb; hx += 7) { g.moveTo(hx, y + LANE); g.lineTo(hx + LANE, y); }
      g.stroke(); g.restore();
      if (xb - xa > 70) {                               // name the source: other sources may still cover this lane
        const full = (gap.sourceName && sc.lanes[gap.lane].label !== gap.sourceName ? gap.sourceName + ' · ' : '') + gapLabel(gap);
        const txt = g.measureText(full).width + 14 < xb - xa ? full : gapLabel(gap);
        if (g.measureText(txt).width + 14 < xb - xa) { const w = g.measureText(txt).width; g.fillStyle = th.bg; g.globalAlpha = 0.78; g.fillRect(xa + 4, y + LANE / 2 - 7, w + 6, 14); g.globalAlpha = 1; g.fillStyle = col; g.fillText(txt, xa + 7, y + LANE / 2); }
      }
      this.hits.push({ type: 'gap', gap, x0: xa, x1: xb, y0: y, y1: y + LANE });
    }

    // density bins for busy lanes
    const { total, inferred, peak } = sc.agg, bw = sc.binPx, logMax = Math.log(sc.maxBin + 1);
    for (let L = 0; L < sc.lanes.length; L++) {
      if (sc.laneDetail[L]) continue;
      const y = ly[L] + oy; if (y > H || y + LANE < AXIS) continue;
      for (let b = 0, p = L * sc.bins; b < sc.bins; b++, p++) {
        const v = total[p]; if (!v) continue;
        const h = Math.max(1.5, (Math.log(v + 1) / logMax) * (LANE - 6));
        g.fillStyle = th.sev[peak[p]]; g.globalAlpha = peak[p] >= 3 ? 0.95 : 0.6;
        g.fillRect(GUTTER + b * bw, y + LANE - 2 - h, Math.max(1, bw - 1), h);
        if (inferred[p]) { g.globalAlpha = 1; g.fillStyle = th.bg; g.fillRect(GUTTER + b * bw, y + LANE - 2 - h, Math.max(1, bw - 1), Math.max(1, h * inferred[p] / v) ); }
      }
      g.globalAlpha = 1;
    }

    // positions of everything that can be an edge endpoint
    const pos = new Map();
    const rowH = (LANE - 8) / sc.maxRows;
    for (let k = 0; k < sc.marks.length; k++) { const i = sc.marks[k]; pos.set(i, [X((s.tMin[i] + s.tMax[i]) / 2), ly[sc.lane[i]] + oy + 4 + rowH * (sc.rows[k] + 0.5)]); }
    for (const i of sc.pins) pos.set(i, [X((s.tMin[i] + s.tMax[i]) / 2), ly[sc.lane[i]] + oy + 7]);
    const focus = sc.cited.size > 0;

    // edges
    for (const e of sc.edges) {
      const a = pos.get(e.a) || [X((s.tMin[e.a] + s.tMax[e.a]) / 2), ly[sc.lane[e.a]] + oy + LANE / 2];
      const b = pos.get(e.b) || [X((s.tMin[e.b] + s.tMax[e.b]) / 2), ly[sc.lane[e.b]] + oy + LANE / 2];
      const hot = (sc.cited.has(e.a) && sc.cited.has(e.b)) || sc.selected === e.a || sc.selected === e.b;
      g.strokeStyle = e.violated ? th.conflict : th.edge; g.globalAlpha = hot ? 0.95 : focus ? 0.15 : 0.4; g.lineWidth = hot ? 1.6 : 1;
      g.setLineDash(e.type === 'causal' ? [] : e.type === 'before' ? [6, 4] : [1.5, 3]);
      const mx = (a[0] + b[0]) / 2;
      g.beginPath(); g.moveTo(a[0], a[1]); g.bezierCurveTo(mx, a[1], mx, b[1], b[0], b[1]); g.stroke();
      if (e.type !== 'correlated') {
        const ang = Math.atan2(b[1] - a[1], Math.max(8, b[0] - mx)); g.setLineDash([]);
        g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] - 7 * Math.cos(ang - 0.4), b[1] - 7 * Math.sin(ang - 0.4));
        g.moveTo(b[0], b[1]); g.lineTo(b[0] - 7 * Math.cos(ang + 0.4), b[1] - 7 * Math.sin(ang + 0.4)); g.stroke();
      }
    }
    g.setLineDash([]); g.globalAlpha = 1;

    // marks
    const labels = [];
    const drawMark = (i, cy, pin) => {
      const fl = s.flags[i], xa = X(s.tMin[i]), xb = X(s.tMax[i]), xm = (xa + xb) / 2;
      const col = th.sev[s.sev[i]], cited = sc.cited.has(i), sel = sc.selected === i;
      const r = fl & F.KEY ? 4.5 : 3.2, hollow = fl & F.INFERRED;
      g.globalAlpha = focus && !cited && !sel ? 0.3 : 1;
      if (xb - xa > 3) {                                   // uncertainty or duration: draw the interval, not a point
        g.fillStyle = col; g.globalAlpha *= hollow ? 0.12 : 0.28; g.fillRect(xa, cy - 3, xb - xa, 6);
        g.globalAlpha = focus && !cited && !sel ? 0.3 : 1; g.strokeStyle = col; g.lineWidth = 1;
        g.setLineDash(fl & (F.INFERRED | F.UNANCHORED) ? [3, 3] : []);
        g.strokeRect(xa + 0.5, cy - 3.5, Math.max(1, xb - xa - 1), 7); g.setLineDash([]);
      }
      const st = sc.hyp && sc.hyp.byEvent.get(i);
      if (st) { g.strokeStyle = st.stance === 'contradict' ? th.contradict : th.support; g.lineWidth = 2.5; g.beginPath(); g.arc(xm, cy, r + 3.5, 0, 6.2832); g.stroke(); }
      g.beginPath();
      if (fl & F.KEY) { g.moveTo(xm, cy - r - 1); g.lineTo(xm + r + 1, cy); g.lineTo(xm, cy + r + 1); g.lineTo(xm - r - 1, cy); g.closePath(); }
      else g.arc(xm, cy, r, 0, 6.2832);
      if (hollow) { g.fillStyle = th.bg; g.fill(); g.strokeStyle = col; g.lineWidth = 1.6; g.stroke(); } else { g.fillStyle = col; g.fill(); }
      if (fl & F.CONFLICT) { g.strokeStyle = th.conflict; g.lineWidth = 2; g.beginPath(); g.moveTo(xm - 6, cy - 6); g.lineTo(xm + 6, cy + 6); g.moveTo(xm + 6, cy - 6); g.lineTo(xm - 6, cy + 6); g.stroke(); }
      if (cited || sel) { g.strokeStyle = sel ? th.select : th.cited; g.lineWidth = 1.5; g.beginPath(); g.arc(xm, cy, r + (st ? 6.5 : 4), 0, 6.2832); g.stroke(); labels.push([i, xm, cy, sel]); }
      g.globalAlpha = 1;
      this.hits.push({ type: 'event', i, x: xm, y: cy, x0: xa, x1: xb });
    };
    for (let k = 0; k < sc.marks.length; k++) { const i = sc.marks[k], p = pos.get(i); if (p[1] > AXIS - 8 && p[1] < H + 8) drawMark(i, p[1], false); }
    for (const i of sc.pins) { const p = pos.get(i); if (p[1] > AXIS - 8 && p[1] < H + 8) drawMark(i, p[1], true); }

    // labels for cited and selected events, with simple collision avoidance
    g.font = '11px ui-sans-serif, system-ui, sans-serif'; const boxes = [];
    labels.sort((a, b) => b[3] - a[3] || a[1] - b[1]);
    for (const [i, xm, cy, sel] of labels) {
      const txt = (s.rows[i].id ? s.rows[i].id + '  ' : '') + clip(s.rows[i].label, 46), w = g.measureText(txt).width + 8;
      let bx = xm + 11, by = cy - 8; if (bx + w > W) bx = xm - 11 - w;
      let tries = 0; while (tries++ < 6 && boxes.some((q) => bx < q[0] + q[2] && bx + w > q[0] && by < q[1] + 16 && by + 16 > q[1])) by -= 17;
      if (tries > 6) continue;
      boxes.push([bx, by, w]);
      g.fillStyle = th.panel; g.globalAlpha = 0.92; g.fillRect(bx, by, w, 16); g.globalAlpha = 1;
      g.fillStyle = sel ? th.select : th.text; g.fillText(txt, bx + 4, by + 8);
    }
    g.restore();

    // gutter
    g.fillStyle = th.bg; g.fillRect(0, AXIS, GUTTER, H - AXIS);
    let prev = null, gi = -1;
    for (let L = 0; L < sc.lanes.length; L++) {
      const ln = sc.lanes[L], y = ly[L] + oy;
      if (ln.group !== prev) { prev = ln.group; gi++; }
      if (y > H || y + LANE < AXIS) continue;
      g.fillStyle = th.group[gi % th.group.length]; g.fillRect(0, y + 1, 3, LANE - 2);
      g.fillStyle = th.text; g.fillText(clip(ln.label, 20), 10, y + LANE / 2 - 5);
      g.fillStyle = th.dim; g.fillText(`${ln.group.replace(/^\d+ /, '')} · ${fmtCount(sc.laneTotal[L])}`, 10, y + LANE / 2 + 8);
    }
    // axis
    g.fillStyle = th.panel; g.fillRect(0, 0, W, AXIS);
    g.fillStyle = th.axis; g.textAlign = 'left';
    for (const t of tk.ticks) { const x = X(t); if (x > GUTTER - 2 && x < W - 40) g.fillText(fmtTick(t, tk.step), x + 4, AXIS / 2); }
    g.fillStyle = th.dim; g.fillText('UTC  ' + fmtTime(sc.t0, tk.step >= US.d ? US.d : US.min).slice(0, 10), 10, AXIS / 2);
    g.strokeStyle = th.grid; g.beginPath(); g.moveTo(0, AXIS + 0.5); g.lineTo(W, AXIS + 0.5); g.moveTo(GUTTER + 0.5, AXIS); g.lineTo(GUTTER + 0.5, H); g.stroke();

    this.lastMs = performance.now() - t0f;
    if (this.onFrame) this.onFrame(this.lastMs, sc);
  }

  /** What is under a pixel: an event, a gap or a density bin. */
  pick(px, py) {
    let best = null, bd = 100;
    for (const h of this.hits) {
      if (h.type !== 'event') continue;
      const dx = px < h.x0 ? h.x0 - px : px > h.x1 ? px - h.x1 : 0, dy = Math.abs(py - h.y), d = Math.min(dx * dx + dy * dy, (px - h.x) ** 2 + dy * dy);
      if (d < bd) { bd = d; best = h; }
    }
    if (best) return best;
    for (const h of this.hits) if (h.type === 'gap' && px >= h.x0 && px <= h.x1 && py >= h.y0 && py <= h.y1) return h;
    const sc = this.scene; if (!sc || px < GUTTER || py < AXIS) return null;
    for (let L = 0; L < sc.lanes.length; L++) {
      const y = this.laneY[L] - this.scrollY;
      if (py >= y && py < y + LANE && !sc.laneDetail[L]) {
        const b = Math.floor((px - GUTTER) / sc.binPx), p = L * sc.bins + b, w = (sc.t1 - sc.t0) / sc.bins;
        if (b >= 0 && b < sc.bins && sc.agg.total[p]) return { type: 'bin', lane: sc.lanes[L], count: sc.agg.total[p], inferred: sc.agg.inferred[p], peak: sc.agg.peak[p], t0: sc.t0 + b * w, t1: sc.t0 + (b + 1) * w };
      }
    }
    return null;
  }
}

export function clip(s, n) { s = s || ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; }
export function fmtCount(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n); }
export function fmtTick(t, step) {
  if (step >= 28 * US.d) return fmtTime(t, US.d).slice(0, 7);
  if (step >= US.d) return fmtTime(t, US.d).slice(5);
  const f = fmtTime(t, step >= US.min ? US.min : step >= US.s ? US.s : step >= US.ms ? US.ms : 1);
  return step >= US.h ? f.slice(5) : f.slice(11);
}
