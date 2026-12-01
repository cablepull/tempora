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
    // Focus: when the reader is pointed at a set of events, that set is drawn at full strength
    // with a glow and everything else is pushed well back, so the split is unmistakable.
    const fset = sc.focus.set, focus = fset.size > 0, fedges = sc.focus.edges;
    const BACK = 0.16;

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
      g.globalAlpha = 0.15; g.fillStyle = col; g.fillRect(xa, y, xb - xa, LANE);
      g.globalAlpha = 0.65; g.strokeStyle = col; g.lineWidth = 1; g.beginPath();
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
        const h = Math.max(2, (Math.log(v + 1) / logMax) * (LANE - 6));
        g.fillStyle = th.sev[peak[p]]; g.globalAlpha = (peak[p] >= 3 ? 1 : 0.8) * (focus ? 0.3 : 1);
        g.fillRect(GUTTER + b * bw, y + LANE - 2 - h, Math.max(1, bw - 1), h);
        if (inferred[p]) { g.globalAlpha = 1; g.fillStyle = th.bg; g.fillRect(GUTTER + b * bw, y + LANE - 2 - h, Math.max(1, bw - 1), Math.max(1, h * inferred[p] / v)); }
      }
      g.globalAlpha = 1;
    }

    // positions of everything that can be an edge endpoint
    const pos = new Map();
    const rowH = (LANE - 8) / sc.maxRows;
    for (let k = 0; k < sc.marks.length; k++) { const i = sc.marks[k]; pos.set(i, [X((s.tMin[i] + s.tMax[i]) / 2), ly[sc.lane[i]] + oy + 4 + rowH * (sc.rows[k] + 0.5)]); }
    for (const i of sc.pins) pos.set(i, [X((s.tMin[i] + s.tMax[i]) / 2), ly[sc.lane[i]] + oy + 7]);
    const at = (i) => pos.get(i) || [X((s.tMin[i] + s.tMax[i]) / 2), ly[sc.lane[i]] + oy + LANE / 2];

    // Links. Each is stroked twice: a dark halo first, so the line stays legible over dense lanes
    // and at wide zoom, then the line itself. Hot links (touching the focus) glow.
    const curve = (a, b) => { const mx = (a[0] + b[0]) / 2; g.beginPath(); g.moveTo(a[0], a[1]); g.bezierCurveTo(mx, a[1], mx, b[1], b[0], b[1]); g.stroke(); };
    const arrow = (a, b, size) => {
      const mx = (a[0] + b[0]) / 2, ang = Math.atan2(b[1] - a[1], Math.max(8, b[0] - mx));
      g.beginPath(); g.moveTo(b[0] - size * Math.cos(ang - 0.4), b[1] - size * Math.sin(ang - 0.4)); g.lineTo(b[0], b[1]);
      g.lineTo(b[0] - size * Math.cos(ang + 0.4), b[1] - size * Math.sin(ang + 0.4)); g.stroke();
    };
    const link = (a, b, col, dash, hot, head) => {
      const w = hot ? 2.6 : 1.3, alpha = hot ? 1 : focus ? 0.14 : 0.7;
      g.setLineDash([]); g.globalAlpha = alpha * 0.9; g.strokeStyle = th.bg; g.lineWidth = w + 3; curve(a, b);
      g.setLineDash(dash); g.globalAlpha = alpha; g.strokeStyle = col; g.lineWidth = w;
      if (hot) { g.shadowColor = col; g.shadowBlur = 12; }
      curve(a, b);
      if (head) { g.setLineDash([]); arrow(a, b, hot ? 10 : 7); }
      g.shadowBlur = 0;
    };
    const ordered = [...sc.edges].sort((p, q) => fedges.has(p) - fedges.has(q));      // hot links on top
    for (const e of ordered) {
      const hot = fedges.has(e);
      link(at(e.a), at(e.b), e.violated ? th.conflict : hot ? th.hot : th.edge,
        e.type === 'causal' ? [] : e.type === 'before' ? [6, 4] : [1.5, 3], hot, e.type !== 'correlated');
    }
    // Provenance links: from the evidence to the event that rests on it. Always present and
    // always a different colour from causal links; when the event is in focus they pop.
    for (const p of [...sc.prov].sort((a, b) => a.hot - b.hot)) {
      const a = at(p.a), b = at(p.b);
      if (p.hot) { g.setLineDash([]); g.globalAlpha = 0.35; g.strokeStyle = th.prov; g.lineWidth = 9; g.shadowColor = th.prov; g.shadowBlur = 18; curve(a, b); g.shadowBlur = 0; }
      link(a, b, th.prov, p.hot ? [] : [2, 4], p.hot, true);
    }
    g.setLineDash([]); g.globalAlpha = 1;

    // marks
    const labels = [];
    const drawMark = (i, cy) => {
      const fl = s.flags[i], xa = X(s.tMin[i]), xb = X(s.tMax[i]), xm = (xa + xb) / 2;
      const col = th.sev[s.sev[i]], cited = sc.cited.has(i), sel = sc.selected === i, inF = fset.has(i);
      const r = fl & F.KEY ? 4.5 : 3.2, hollow = fl & F.INFERRED, base = focus && !inF ? BACK : 1;
      g.globalAlpha = base;
      if (inF) { g.shadowColor = sel ? th.select : col; g.shadowBlur = sel ? 22 : 14; }
      if (xb - xa > 3) {                                   // uncertainty or duration: draw the interval, not a point
        g.fillStyle = col; g.globalAlpha = base * (hollow ? 0.14 : 0.32); g.fillRect(xa, cy - 3, xb - xa, 6);
        g.globalAlpha = base; g.strokeStyle = col; g.lineWidth = 1;
        g.setLineDash(fl & (F.INFERRED | F.UNANCHORED) ? [3, 3] : []);
        g.strokeRect(xa + 0.5, cy - 3.5, Math.max(1, xb - xa - 1), 7); g.setLineDash([]);
      }
      const st = sc.hyp && sc.hyp.byEvent.get(i);
      const sd = sc.stand.get(i);
      if (st) {
        // Ring style is the tier (direct heavy, correlated thin, suspected dotted, no weight faint),
        // so strength reads without colour; colour is the direction.
        const tr = sd ? sd.tier : null;
        g.strokeStyle = st.stance === 'contradict' ? th.contradict : th.support;
        g.lineWidth = tr === 'direct' ? 3.6 : tr === 'correlated' ? 1.8 : 1.4;
        if (tr === 'suspected') g.setLineDash([1.5, 3]); else if (!tr) { g.setLineDash([1, 5]); g.globalAlpha = base * 0.6; }
        g.beginPath(); g.arc(xm, cy, r + 3.5, 0, 6.2832); g.stroke(); g.setLineDash([]); g.globalAlpha = base;
        if (sd && sd.n >= 2 && tr) { g.fillStyle = g.strokeStyle; g.font = '700 10px ui-sans-serif, system-ui, sans-serif'; g.fillText('\u00d7' + sd.n, xm + r + 7, cy + r + 9); g.font = '11px ui-sans-serif, system-ui, sans-serif'; }
      }
      if (sd && sd.supplied) {                             // supplied by someone else: a tab, hollow until verified
        g.strokeStyle = th.supplied; g.fillStyle = th.supplied; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(xm - r - 8, cy - r - 8); g.lineTo(xm - r - 1, cy - r - 8); g.lineTo(xm - r - 8, cy - r - 1); g.closePath();
        if (sd.unverified) g.stroke(); else g.fill();
      }
      if (sd && sd.linchpin) { g.strokeStyle = th.hot; g.lineWidth = 1.4; g.beginPath(); g.moveTo(xm, cy + r + 5); g.lineTo(xm, cy + r + 11); g.moveTo(xm - 4, cy + r + 11); g.lineTo(xm + 4, cy + r + 11); g.stroke(); }
      g.beginPath();
      if (fl & F.KEY) { g.moveTo(xm, cy - r - 1); g.lineTo(xm + r + 1, cy); g.lineTo(xm, cy + r + 1); g.lineTo(xm - r - 1, cy); g.closePath(); }
      else g.arc(xm, cy, r, 0, 6.2832);
      if (hollow) { g.fillStyle = th.bg; g.fill(); g.strokeStyle = col; g.lineWidth = 1.6; g.stroke(); } else { g.fillStyle = col; g.fill(); }
      if (fl & F.CONFLICT) { g.strokeStyle = th.conflict; g.lineWidth = 2; g.beginPath(); g.moveTo(xm - 6, cy - 6); g.lineTo(xm + 6, cy + 6); g.moveTo(xm + 6, cy - 6); g.lineTo(xm - 6, cy + 6); g.stroke(); }
      if (inF || cited) {
        // Under a hypothesis lens there are three states: supports, contradicts (the coloured ring
        // above), and not addressed, which gets a dashed neutral ring so it reads as "this
        // hypothesis says nothing about this" and not as an omission.
        const unaddressed = sc.hyp && !st && !sel;
        g.strokeStyle = sel ? th.select : inF && !unaddressed ? th.cited : th.dim; g.lineWidth = sel ? 2.4 : 1.6;
        if (unaddressed) { g.setLineDash([3, 3]); g.shadowBlur = 0; }
        g.beginPath(); g.arc(xm, cy, r + (st ? 6.5 : 4) + (sel ? 1.5 : 0), 0, 6.2832); g.stroke(); g.setLineDash([]);
        if (inF) labels.push([i, xm, cy, sel]);
      }
      g.shadowBlur = 0;
      const was = sc.ghosts.get(i);
      if (was) {                                          // evidence never moves silently: show where it was
        const ga = X(was[0]), gb = X(was[1]), gm = (ga + gb) / 2;
        g.globalAlpha = 0.9; g.strokeStyle = th.fresh; g.lineWidth = 1; g.setLineDash([2, 3]);
        g.strokeRect(Math.min(ga, gm - 4) + 0.5, cy - 5.5, Math.max(gb - ga, 8), 11);
        g.beginPath(); g.moveTo(gm, cy); g.lineTo(xm, cy); g.stroke(); g.setLineDash([]);
      }
      if (sc.fresh.has(i)) {                              // new since the reader last acknowledged
        g.globalAlpha = 1; g.strokeStyle = th.fresh; g.lineWidth = 1.6; g.shadowColor = th.fresh; g.shadowBlur = 8;
        const q = r + (st ? 9.5 : inF || cited ? 7.5 : 4.5);
        g.beginPath(); g.moveTo(xm - q, cy - q + 4); g.lineTo(xm - q, cy - q); g.lineTo(xm - q + 4, cy - q);
        g.moveTo(xm + q - 4, cy - q); g.lineTo(xm + q, cy - q); g.lineTo(xm + q, cy - q + 4);
        g.moveTo(xm + q, cy + q - 4); g.lineTo(xm + q, cy + q); g.lineTo(xm + q - 4, cy + q);
        g.moveTo(xm - q + 4, cy + q); g.lineTo(xm - q, cy + q); g.lineTo(xm - q, cy + q - 4); g.stroke();
        g.shadowBlur = 0;
      }
      g.globalAlpha = 1;
      this.hits.push({ type: 'event', i, x: xm, y: cy, x0: xa, x1: xb });
    };
    const order = [];
    for (let k = 0; k < sc.marks.length; k++) order.push(sc.marks[k]);
    for (const i of sc.pins) order.push(i);
    order.sort((a, b) => fset.has(a) - fset.has(b) || (sc.selected === a) - (sc.selected === b));   // focus on top, selection last
    for (const i of order) { const p = pos.get(i); if (p[1] > AXIS - 8 && p[1] < H + 8) drawMark(i, p[1]); }

    // Labels for the focus set, with simple collision avoidance. The selected event also states its
    // provenance on a second line, so where it comes from is readable without opening anything.
    g.font = '11px ui-sans-serif, system-ui, sans-serif'; const boxes = [];
    labels.sort((a, b) => b[3] - a[3] || a[1] - b[1]);
    for (const [i, xm, cy, sel] of labels) {
      const row = s.rows[i], txt = (row.id ? row.id + '  ' : '') + clip(row.label, 46);
      const prov = sel ? provLine(s, i, F) : null;
      const w = Math.max(g.measureText(txt).width, prov ? g.measureText(prov).width : 0) + 10, hgt = prov ? 31 : 16;
      let bx = xm + 12, by = cy - 8; if (bx + w > W) bx = xm - 12 - w;
      let tries = 0; while (tries++ < 7 && boxes.some((q) => bx < q[0] + q[2] && bx + w > q[0] && by < q[1] + q[3] && by + hgt > q[1])) by -= 17;
      if (tries > 7) continue;
      boxes.push([bx, by, w, hgt]);
      g.fillStyle = th.panel; g.globalAlpha = 0.94; g.fillRect(bx, by, w, hgt); g.globalAlpha = 1;
      if (sel) { g.strokeStyle = th.select; g.lineWidth = 1; g.strokeRect(bx + 0.5, by + 0.5, w - 1, hgt - 1); }
      g.fillStyle = sel ? th.select : th.text; g.fillText(txt, bx + 5, by + 8);
      if (prov) { g.fillStyle = th.prov; g.fillText(prov, bx + 5, by + 23); }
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
      if (sc.laneStatus && sc.laneStatus[L]) {          // asset status: a filled square, hollow when it could not be assessed
        const stt = sc.laneStatus[L], c = th.status[stt]; g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 1.5;
        if (stt === 'not-assessable' || stt === 'no-evidence') g.strokeRect(GUTTER - 16.5, y + LANE / 2 - 5.5, 9, 9); else g.fillRect(GUTTER - 17, y + LANE / 2 - 6, 10, 10);
        if (stt === 'disputed') { g.fillStyle = th.bg; g.fillText('?', GUTTER - 15, y + LANE / 2); }
      }
      g.fillStyle = th.dim; g.fillText(`${ln.group.replace(/^\d+ /, '')} · ${fmtCount(sc.laneTotal[L])}`, 10, y + LANE / 2 + 8);
      if (sc.freshLane[L]) { const t = `+${fmtCount(sc.freshLane[L])} new`; g.fillStyle = th.fresh; g.fillText(t, GUTTER - 8 - g.measureText(t).width, y + LANE / 2 - 5); }
    }
    // axis
    g.fillStyle = th.panel; g.fillRect(0, 0, W, AXIS);
    g.fillStyle = th.axis; g.textAlign = 'left';
    for (const t of tk.ticks) { const x = X(t); if (x > GUTTER - 2 && x < W - 40) g.fillText(fmtTick(t, tk.step), x + 4, AXIS / 2); }
    g.fillStyle = th.dim; g.fillText('UTC  ' + fmtTime(sc.t0, tk.step >= US.d ? US.d : US.min).slice(0, 10), 10, AXIS / 2);
    g.strokeStyle = th.grid; g.beginPath(); g.moveTo(0, AXIS + 0.5); g.lineTo(W, AXIS + 0.5); g.moveTo(GUTTER + 0.5, AXIS); g.lineTo(GUTTER + 0.5, H); g.stroke();

    if (sc.folded) { g.fillStyle = th.dim; g.fillText(`${sc.folded} lane${sc.folded === 1 ? '' : 's'} with nothing relevant ${sc.folded === 1 ? 'is' : 'are'} folded away`, 10, H - 10); }
    // New evidence that is off screen: say how much, and which way.
    for (const side of [0, 1]) {
      const nOff = sc.freshOff[side]; if (!nOff) continue;
      const t = side ? `${fmtCount(nOff)} new ▶` : `◀ ${fmtCount(nOff)} new`, w = g.measureText(t).width + 14, x = side ? W - w - 8 : GUTTER + 8, y = AXIS + 8;
      g.fillStyle = th.fresh; g.fillRect(x, y, w, 20); g.fillStyle = th.bg; g.fillText(t, x + 7, y + 10);
      this.hits.push({ type: 'fresh', side, x0: x, x1: x + w, y0: y, y1: y + 20 });
    }

    this.lastMs = performance.now() - t0f;
    if (this.onFrame) this.onFrame(this.lastMs, sc);
  }

  /** What is under a pixel: an event, a gap or a density bin. */
  /** The lane under a point in the label gutter, or null. */
  laneAt(px, py) { const sc = this.scene; if (!sc || px >= GUTTER || py < AXIS) return null; for (let L = 0; L < sc.lanes.length; L++) { const y = this.laneY[L] - this.scrollY; if (py >= y && py < y + LANE) return sc.lanes[L]; } return null; }
  pick(px, py) {
    for (const h of this.hits) if (h.type === 'fresh' && px >= h.x0 && px <= h.x1 && py >= h.y0 && py <= h.y1) return h;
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

/** One line saying where an event comes from. */
export function provLine(s, i, F) {
  const row = s.rows[i];
  if (s.flags[i] & F.INFERRED) {
    const on = (s.restsOn.get(i) || []).map((j) => s.rows[j].id).filter(Boolean);
    return 'INFERRED' + (on.length ? ' · rests on ' + on.join(', ') : ' · no linked evidence');
  }
  const src = s.sources.items[s.source[i]];
  return 'SOURCE  ' + clip(src.name || src.id, 34) + (row.sha256 ? ' · hashed' : '');
}
export function clip(s, n) { s = s || ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; }
export function fmtCount(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n); }
export function fmtTick(t, step) {
  if (step >= 28 * US.d) return fmtTime(t, US.d).slice(0, 7);
  if (step >= US.d) return fmtTime(t, US.d).slice(5);
  const f = fmtTime(t, step >= US.min ? US.min : step >= US.s ? US.s : step >= US.ms ? US.ms : 1);
  return step >= US.h ? f.slice(5) : f.slice(11);
}
