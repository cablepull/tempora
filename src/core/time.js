// Time is stored as float64 MICROSECONDS since the Unix epoch.
// Integers are exact in f64 up to 2^53, i.e. microsecond-exact until the year 2255.
// Display is always UTC: a forensic timeline must never depend on the viewer's locale.

export const US = { ms: 1e3, s: 1e6, min: 6e7, h: 3.6e9, d: 8.64e10 };

/** Accepts µs number, ISO-8601 string (µs precision kept), Date, or null (unanchored). */
export function parseTime(v) {
  if (v == null) return NaN;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime() * 1e3;
  const m = /^(.*?T\d\d:\d\d:\d\d)(?:\.(\d+))?(Z|[+-]\d\d:?\d\d)?$/.exec(v);
  if (!m) {
    const ms = Date.parse(v);
    if (Number.isNaN(ms)) throw new Error(`tempora: unparseable time "${v}"`);
    return ms * 1e3;
  }
  const ms = Date.parse(m[1] + (m[3] || 'Z'));
  if (Number.isNaN(ms)) throw new Error(`tempora: unparseable time "${v}"`);
  const frac = m[2] ? Math.round(Number('0.' + m[2]) * 1e6) : 0;
  return ms * 1e3 + frac;
}

const p2 = (n) => String(n).padStart(2, '0');

/** Format µs as UTC. `res` is the smallest unit worth showing, in µs. */
export function fmtTime(us, res = US.s) {
  if (!Number.isFinite(us)) return 'unanchored';
  const whole = Math.floor(us / 1e6);
  const micro = Math.round(us - whole * 1e6);
  const d = new Date(whole * 1e3);
  let s = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
  if (res >= US.d) return s;
  s += ` ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
  if (res >= US.min) return s;
  s += `:${p2(d.getUTCSeconds())}`;
  if (res >= US.s) return s;
  return s + '.' + String(micro).padStart(6, '0').slice(0, res >= US.ms ? 3 : 6);
}

export function fmtDuration(us) {
  const a = Math.abs(us);
  if (a < 1e3) return `${Math.round(us)} µs`;
  if (a < 1e6) return `${+(us / 1e3).toFixed(1)} ms`;
  if (a < 6e7) return `${+(us / 1e6).toFixed(1)} s`;
  if (a < 3.6e9) return `${+(us / 6e7).toFixed(1)} min`;
  if (a < 8.64e10) return `${+(us / 3.6e9).toFixed(1)} h`;
  return `${+(us / 8.64e10).toFixed(1)} d`;
}

const LADDER = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5,
  1e6, 2e6, 5e6, 1e7, 1.5e7, 3e7, 6e7, 1.2e8, 3e8, 6e8, 9e8, 1.8e9, 3.6e9, 7.2e9, 1.08e10, 2.16e10,
  4.32e10, 8.64e10, 1.728e11, 6.048e11];

/** Tick positions for [t0,t1] aiming at `target` ticks. Months/years use calendar boundaries. */
export function ticks(t0, t1, target = 8) {
  const span = t1 - t0;
  const raw = span / target;
  const out = [];
  if (raw <= LADDER[LADDER.length - 1]) {
    const step = LADDER.find((s) => s >= raw) || LADDER[LADDER.length - 1];
    for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) out.push(t);
    return { step, ticks: out };
  }
  const months = raw / (30.44 * US.d);
  const mStep = [1, 2, 3, 6, 12, 24, 60, 120].find((m) => m >= months) || 120;
  const d = new Date(t0 / 1e3);
  let y = d.getUTCFullYear(), m = Math.floor(d.getUTCMonth() / mStep) * mStep;
  if (mStep >= 12) { y = Math.floor(y / (mStep / 12)) * (mStep / 12); m = 0; }
  for (let i = 0; i < 400; i++) {
    const t = Date.UTC(y, m, 1) * 1e3;
    if (t > t1) break;
    if (t >= t0) out.push(t);
    m += mStep; y += Math.floor(m / 12); m %= 12;
  }
  return { step: mStep * 30.44 * US.d, ticks: out };
}
