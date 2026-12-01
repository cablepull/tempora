// WebGL2 3D renderer. Same scene as the 2D renderer, different projection:
//   X  time          Z  lanes (entities)          Y  activity height, and room for causal arcs
// What the third dimension buys: causal links arc ABOVE the floor instead of crossing every lane
// between their endpoints, density becomes a skyline you can read obliquely, and evidence gaps
// stand up as curtains you cannot miss. No dependencies: one instanced-box program, one line program.
import { buildScene } from './scene.js';
import { DARK, hexRgb, gapColor } from './theme.js';
import { ticks } from '../core/time.js';
import { clip, fmtTick } from './canvas2d.js';

const WX = 12, LANE_Z = 0.4, GROUP_Z = 0.24;

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iCenter; layout(location=3) in vec3 iSize; layout(location=4) in vec4 iColor;
uniform mat4 uVP; out vec4 vColor; out vec3 vN; out float vY;
void main(){ vec3 p = iCenter + aPos * iSize; vColor = iColor; vN = aNormal; vY = aPos.y; gl_Position = uVP * vec4(p, 1.0); }`;
const FS = `#version 300 es
precision mediump float; in vec4 vColor; in vec3 vN; in float vY; out vec4 o;
void main(){ float l = 0.58 + 0.42 * max(dot(normalize(vN), normalize(vec3(0.35, 0.85, 0.4))), 0.0);
  o = vec4(vColor.rgb * l * (0.9 + 0.1 * (vY + 0.5)), vColor.a); }`;
const LVS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aColor; uniform mat4 uVP; out vec4 vColor;
void main(){ vColor = aColor; gl_Position = uVP * vec4(aPos, 1.0); }`;
const LFS = `#version 300 es
precision mediump float; in vec4 vColor; out vec4 o; void main(){ o = vColor; }`;

// ---- minimal mat4 (column-major) -------------------------------------------------------------
function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
function lookAt(e, c, up) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
}
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}

function cube() {
  const f = [[0, 0, 1, 1, 2], [0, 0, -1, 1, 2], [1, 0, 0, 2, 1], [-1, 0, 0, 2, 1], [0, 1, 0, 0, 2], [0, -1, 0, 0, 2]], v = [];
  for (const [nx, ny, nz] of f) {
    const n = [nx, ny, nz], ax = n.findIndex((q) => q !== 0), u = (ax + 1) % 3, w = (ax + 2) % 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0]; p[ax] = n[ax] * 0.5; p[u] = a * 0.5 * (n[ax] > 0 ? 1 : -1); p[w] = b * 0.5;
      v.push(p[0], p[1], p[2], nx, ny, nz);
    }
  }
  return new Float32Array(v);
}

export class WebGL3DRenderer {
  /** @param overlay a 2D canvas stacked on top, used only for text */
  constructor(canvas, overlay, tl, opts = {}) {
    this.canvas = canvas; this.overlay = overlay; this.tl = tl; this.theme = opts.theme || DARK;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('tempora: WebGL2 is not available');
    this.cam = { yaw: -0.55, pitch: 0.62, dist: 15.5 }; this.enabled = false; this.raf = 0; this.hits = []; this.lastMs = 0;
    this.prog = this.#program(VS, FS); this.lprog = this.#program(LVS, LFS);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    this.ibuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
    for (const [loc, size, off] of [[2, 3, 0], [3, 3, 12], [4, 4, 24]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 40, off); gl.vertexAttribDivisor(loc, 1); }
    this.lvao = gl.createVertexArray(); gl.bindVertexArray(this.lvao);
    this.lbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.lbuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);
    this.inst = new Float32Array(10 * 4096); this.lines = new Float32Array(7 * 4096);
    this.off = tl.on(() => this.invalidate());
    this.ro = new ResizeObserver(() => this.invalidate()); this.ro.observe(canvas);
  }
  destroy() { this.off(); this.ro.disconnect(); cancelAnimationFrame(this.raf); const e = this.gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); }
  invalidate() { if (!this.raf && this.enabled) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }

  #program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('tempora shader: ' + gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('tempora program: ' + gl.getProgramInfoLog(p));
    return p;
  }

  #box(batch, cx, cy, cz, sx, sy, sz, rgb, a) {
    if (batch.n * 10 + 10 > batch.buf.length) { const nb = new Float32Array(batch.buf.length * 2); nb.set(batch.buf); batch.buf = nb; }
    const o = batch.n++ * 10, b = batch.buf;
    b[o] = cx; b[o + 1] = cy; b[o + 2] = cz; b[o + 3] = sx; b[o + 4] = sy; b[o + 5] = sz; b[o + 6] = rgb[0]; b[o + 7] = rgb[1]; b[o + 8] = rgb[2]; b[o + 9] = a;
  }
  #line(L, a, b, rgb, alpha) {
    if (L.n * 7 + 14 > L.buf.length) { const nb = new Float32Array(L.buf.length * 2); nb.set(L.buf); L.buf = nb; }
    let o = L.n * 7; const q = L.buf; L.n += 2;
    q[o] = a[0]; q[o + 1] = a[1]; q[o + 2] = a[2]; q[o + 3] = rgb[0]; q[o + 4] = rgb[1]; q[o + 5] = rgb[2]; q[o + 6] = alpha; o += 7;
    q[o] = b[0]; q[o + 1] = b[1]; q[o + 2] = b[2]; q[o + 3] = rgb[0]; q[o + 4] = rgb[1]; q[o + 5] = rgb[2]; q[o + 6] = alpha;
  }

  project(p) {
    const m = this.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 0.01) return null;
    const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w;
    return [(x * 0.5 + 0.5) * this.W, (1 - (y * 0.5 + 0.5)) * this.H];
  }

  /** Time under a pixel, by intersecting the view ray with the floor (y = 0). */
  timeAt(px, py) {
    const { eye, target } = this, fwd = norm(sub(target, eye)), right = norm(cross(fwd, [0, 1, 0])), up = cross(right, fwd);
    const th = Math.tan(this.fov / 2), nx = (px / this.W * 2 - 1) * th * (this.W / this.H), ny = (1 - py / this.H * 2) * th;
    const d = [fwd[0] + right[0] * nx + up[0] * ny, fwd[1] + right[1] * nx + up[1] * ny, fwd[2] + right[2] * nx + up[2] * ny];
    const { t0, t1 } = this.tl.view;
    if (d[1] >= -1e-4) return (t0 + t1) / 2;
    const k = -eye[1] / d[1], x = Math.max(0, Math.min(WX, eye[0] + d[0] * k));
    return t0 + (x / WX) * (t1 - t0);
  }

  draw() {
    const tStart = performance.now();
    const gl = this.gl, c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1), W = this.W = c.clientWidth, H = this.H = c.clientHeight;
    if (!W || !H) return;
    for (const cv of [c, this.overlay]) if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const tl = this.tl, s = tl.store, th = this.theme;
    const sc = this.scene = buildScene(tl, 1260, { binPx: 6, detailLimit: 70 });
    const F = sc.FLAG, nL = sc.lanes.length;

    // lane depth positions
    const z = new Float32Array(nL); let cur = 0, prev = null;
    for (let L = 0; L < nL; L++) { if (sc.lanes[L].group !== prev) { if (prev !== null) cur += GROUP_Z; prev = sc.lanes[L].group; } z[L] = cur; cur += LANE_Z; }
    const WZ = this.WZ = cur;
    const xOf = (t) => ((t - sc.t0) / (sc.t1 - sc.t0)) * WX;
    const cx = (t) => Math.max(0, Math.min(WX, xOf(t)));

    // camera
    const cam = this.cam; this.fov = 0.72;
    const target = this.target = [WX / 2, 0.3, WZ / 2];
    const eye = this.eye = [target[0] + cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw), target[1] + cam.dist * Math.sin(cam.pitch), target[2] + cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
    this.vp = mul(perspective(this.fov, W / H, 0.1, 200), lookAt(eye, target, [0, 1, 0]));

    const opaque = { buf: this.inst, n: 0 }, clear = { buf: this.inst2 || (this.inst2 = new Float32Array(10 * 2048)), n: 0 }, L = { buf: this.lines, n: 0 };
    const sev = th.sev.map(hexRgb), bgc = hexRgb(th.bg), lane1 = hexRgb(th.panel), lane2 = hexRgb(th.grid), grp = th.group.map(hexRgb);
    const fset = sc.focus.set, focus = fset.size > 0, fedges = sc.focus.edges;   // same focus set as the 2D renderer
    this.hits = [];

    // floor
    let gi = -1; prev = null;
    for (let l = 0; l < nL; l++) {
      if (sc.lanes[l].group !== prev) { prev = sc.lanes[l].group; gi++; }
      this.#box(opaque, WX / 2, -0.02, z[l], WX, 0.02, LANE_Z * 0.9, l & 1 ? lane1 : lane2, 1);
      this.#box(opaque, -0.12, -0.02, z[l], 0.12, 0.03, LANE_Z * 0.9, grp[gi % grp.length], 1);
    }
    const tk = ticks(sc.t0, sc.t1, 8), gridc = hexRgb(th.dim);
    for (const t of tk.ticks) { const x = xOf(t); this.#line(L, [x, 0.001, -LANE_Z / 2], [x, 0.001, WZ - LANE_Z / 2], gridc, 0.45); }

    // density skyline
    const logMax = Math.log(sc.maxBin + 1), bw = WX / sc.bins;
    for (let l = 0; l < nL; l++) {
      if (sc.laneDetail[l]) continue;
      for (let b = 0, p = l * sc.bins; b < sc.bins; b++, p++) {
        const v = sc.agg.total[p]; if (!v) continue;
        const h = 0.04 + (Math.log(v + 1) / logMax) * 0.85, pk = sc.agg.peak[p];
        if (focus) this.#box(clear, (b + 0.5) * bw, h / 2, z[l], bw * 0.86, h, LANE_Z * 0.6, sev[pk], 0.22);      // background recedes behind the focus set
        else this.#box(opaque, (b + 0.5) * bw, h / 2, z[l], bw * 0.86, h, LANE_Z * 0.6, sev[pk], 1);
      }
    }

    // evidence gaps: a slab on the floor and a translucent curtain
    for (const g of sc.gaps) {
      const xa = cx(g.t0), xb = cx(g.t1); if (xb - xa < 0.01) continue;
      const col = hexRgb(gapColor(th, g));
      this.#box(opaque, (xa + xb) / 2, 0.006, z[g.lane], xb - xa, 0.012, LANE_Z * 0.9, col, 1);
      this.#box(clear, (xa + xb) / 2, 0.75, z[g.lane], xb - xa, 1.5, LANE_Z * 0.86, col, 0.16);
    }

    // events
    const pos = new Map();
    const stanceOf = (i) => sc.hyp && sc.hyp.byEvent.get(i);
    const put = (i, row, pin) => {
      const fl = s.flags[i], xa = cx(s.tMin[i]), xb = cx(s.tMax[i]), xm = (xa + xb) / 2, zl = z[sc.lane[i]];
      const sel = sc.selected === i, hot = fset.has(i), dim = focus && !hot;
      const col = sev[s.sev[i]], key = fl & (F.KEY | F.CONFLICT);
      const y = key ? (hot ? 2.1 : 1.45) + (pin ? 0.12 : 0) : 0.08 + row * 0.11;
      const size = key ? (hot ? 0.17 : 0.12) : 0.07;
      const span = Math.max(xb - xa, 0.0);
      if (span > 0.05) this.#box(clear, xm, key ? 0.02 : y, zl, span, key ? 0.03 : 0.05, LANE_Z * (key ? 0.8 : 0.3), col, dim ? 0.08 : fl & F.INFERRED ? 0.25 : 0.45);
      if (key) this.#box(dim ? clear : opaque, xm, y / 2, zl, 0.022, y, 0.022, col, dim ? 0.14 : 1);
      if (fl & F.INFERRED) this.#box(clear, xm, y, zl, size * 1.15, size * 1.15, size * 1.15, col, dim ? 0.1 : 0.5);
      else this.#box(dim ? clear : opaque, xm, y, zl, size, size, size, col, dim ? 0.14 : 1);
      if (fl & F.CONFLICT) this.#box(opaque, xm, y + size, zl, size * 1.6, 0.03, size * 1.6, hexRgb(th.conflict), 1);
      if (sc.fresh.has(i)) this.#box(clear, xm, y, zl, size * 3.2, size * 3.2, size * 3.2, hexRgb(th.fresh), 0.3);   // new since last acknowledged
      const st = stanceOf(i);
      const sd = sc.stand.get(i), tr = sd ? sd.tier : null;
      if (st) this.#box(opaque, xm, 0.012, zl, tr === 'direct' ? 0.42 : tr === 'correlated' ? 0.26 : 0.12, 0.02, LANE_Z * (tr ? 0.95 : 0.5), hexRgb(st.stance === 'contradict' ? th.contradict : th.support), 1);   // wider plate, stronger tier
      if (sd && sd.supplied) this.#box(sd.unverified ? clear : opaque, xm, y + size * 1.6, zl, size * 0.9, size * 0.5, size * 0.9, hexRgb(th.supplied), sd.unverified ? 0.45 : 1);
      if (hot) {                                  // glow: nested translucent shells
        const gc = hexRgb(sel ? th.select : th.cited);
        this.#box(clear, xm, y, zl, size * 1.8, size * 1.8, size * 1.8, gc, 0.34);
        this.#box(clear, xm, y, zl, size * 2.8, size * 2.8, size * 2.8, gc, sel ? 0.2 : 0.12);
        if (sel) this.#box(clear, xm, y, zl, size * 4, size * 4, size * 4, gc, 0.09);
      }
      pos.set(i, [xm, y, zl]);
      this.hits.push({ type: 'event', i, p: [xm, y, zl], hot, sel });
    };
    for (let k = 0; k < sc.marks.length; k++) put(sc.marks[k], sc.rows[k], false);
    for (const i of sc.pins) put(i, 0, true);

    // causal arcs above the floor
    // GL lines are one pixel wide, so a hot link is drawn as a small bundle of offset arcs.
    const edgec = hexRgb(th.edge), badc = hexRgb(th.conflict), hotc = hexRgb(th.hot), provc = hexRgb(th.prov);
    const mid = (i) => [cx((s.tMin[i] + s.tMax[i]) / 2), 0.1, z[sc.lane[i]]];
    const arc = (a, b, col, alpha, dashed, liftScale, hot) => {
      const lift = (0.35 + 0.16 * Math.abs(a[2] - b[2]) + 0.05 * Math.abs(a[0] - b[0])) * liftScale, N = 18;
      for (const off of hot ? [0, 0.012, -0.012, 0.024, -0.024] : [0]) {
        let p0 = [a[0], a[1] + off, a[2]];
        for (let k = 1; k <= N; k++) {
          const u = k / N, p1 = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + lift * 4 * u * (1 - u) + off, a[2] + (b[2] - a[2]) * u + off * 0.6];
          if (!dashed || k % 2 === 0) this.#line(L, p0, p1, col, alpha);
          p0 = p1;
        }
      }
    };
    for (const e of sc.edges) {
      const hot = fedges.has(e);
      arc(pos.get(e.a) || mid(e.a), pos.get(e.b) || mid(e.b), e.violated ? badc : hot ? hotc : edgec, hot ? 1 : focus ? 0.1 : 0.65, e.type !== 'causal' && !hot, 1, hot);
    }
    // provenance links: lower arcs in their own colour, bundled and bright when in focus
    for (const p of sc.prov) arc(pos.get(p.a) || mid(p.a), pos.get(p.b) || mid(p.b), provc, p.hot ? 1 : focus ? 0.12 : 0.5, !p.hot, 0.55, p.hot);

    // ---- GL passes ----
    gl.viewport(0, 0, c.width, c.height); gl.clearColor(bgc[0], bgc[1], bgc[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const vp = new Float32Array(this.vp);
    gl.useProgram(this.prog); gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, 'uVP'), false, vp);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
    gl.depthMask(true); gl.bufferData(gl.ARRAY_BUFFER, opaque.buf.subarray(0, opaque.n * 10), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, opaque.n);
    gl.useProgram(this.lprog); gl.uniformMatrix4fv(gl.getUniformLocation(this.lprog, 'uVP'), false, vp);
    gl.bindVertexArray(this.lvao); gl.bindBuffer(gl.ARRAY_BUFFER, this.lbuf); gl.bufferData(gl.ARRAY_BUFFER, L.buf.subarray(0, L.n * 7), gl.DYNAMIC_DRAW); gl.drawArrays(gl.LINES, 0, L.n);
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
    gl.depthMask(false); gl.bufferData(gl.ARRAY_BUFFER, clear.buf.subarray(0, clear.n * 10), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, clear.n);
    gl.depthMask(true); gl.bindVertexArray(null);
    this.inst = opaque.buf; this.inst2 = clear.buf; this.lines = L.buf;

    // ---- text overlay ----
    const g = this.overlay.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    g.font = '11px ui-sans-serif, system-ui, sans-serif'; g.textBaseline = 'middle';
    const leftSide = Math.sin(cam.yaw) < 0;                       // put lane labels on the side nearer the camera
    g.fillStyle = th.text; g.textAlign = leftSide ? 'right' : 'left';
    let lastY = -99;                                              // skip a label rather than overprint it
    for (let l = 0; l < nL; l++) { const p = this.project([leftSide ? -0.3 : WX + 0.3, 0, z[l]]); if (p && Math.abs(p[1] - lastY) >= 11) { const t = clip(sc.lanes[l].label, 22), w = g.measureText(t).width; g.fillText(t, leftSide ? Math.max(p[0], w + 4) : Math.min(p[0], W - w - 4), p[1]); lastY = p[1]; } }
    g.fillStyle = th.axis; g.textAlign = 'center';
    const front = Math.cos(cam.yaw) > 0 ? WZ - LANE_Z / 2 + 0.35 : -LANE_Z / 2 - 0.35;
    for (const t of tk.ticks) { const p = this.project([xOf(t), 0, front]); if (p) g.fillText(fmtTick(t, tk.step), p[0], p[1]); }
    g.textAlign = 'left'; const boxes = [];
    for (const h of this.hits) {
      const p = this.project(h.p); h.s = p; if (!p || !h.hot) continue;
      const row = s.rows[h.i], txt = (row.id ? row.id + '  ' : '') + clip(row.label, 44), w = g.measureText(txt).width + 8;
      let bx = p[0] + 10, by = p[1] - 8, tries = 0;
      while (tries++ < 8 && boxes.some((q) => bx < q[0] + q[2] && bx + w > q[0] && by < q[1] + 16 && by + 16 > q[1])) by -= 17;
      if (tries > 8) continue;
      boxes.push([bx, by, w]);
      g.fillStyle = th.panel; g.globalAlpha = 0.9; g.fillRect(bx, by, w, 16); g.globalAlpha = 1;
      g.fillStyle = h.sel ? th.select : th.text; g.fillText(txt, bx + 4, by + 8);
    }
    this.lastMs = performance.now() - tStart;
    if (this.onFrame) this.onFrame(this.lastMs, sc);
  }

  pick(px, py) {
    let best = null, bd = 196;
    for (const h of this.hits) { if (!h.s) continue; const d = (h.s[0] - px) ** 2 + (h.s[1] - py) ** 2; if (d < bd) { bd = d; best = h; } }
    return best;
  }
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
