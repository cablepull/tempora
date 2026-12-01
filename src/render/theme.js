// Colours carry meaning; nothing here is decorative.
//   severity   fill ramp, cool to hot
//   stance     ring colour under the active hypothesis (teal supports, magenta contradicts)
//   inferred   never by colour alone: hollow marks and dashed outlines
export const DARK = {
  bg: '#0e1116', panel: '#151a22', grid: '#2a3443', laneAlt: '#131820', text: '#d6dde8', dim: '#7c8798', axis: '#a9b4c6',
  sev: ['#7387a6', '#6f8fb8', '#58a6c9', '#e0b34a', '#ee8a3a', '#f0524f'],
  support: '#35d0a5', contradict: '#e860d6', cited: '#ffffff', select: '#ffe36e', conflict: '#ff3b30',
  edge: '#b3c4de', hot: '#ffffff', prov: '#ffd166', fresh: '#6ef3ff', supplied: '#ff9f6b',
  status: { confirmed: '#f0524f', disputed: '#e056fd', likely: '#ff9f43', suspected: '#e0b34a', 'not-assessable': '#7c8798', 'no-evidence': '#4a5567', cleared: '#35d0a5' }, gapDeclared: '#f0524f', gapBenign: '#7d8fb3', gapDetected: '#e0b34a', group: ['#6f8fb8', '#35d0a5', '#e0b34a', '#c58af9', '#58a6c9', '#ee8a3a', '#9aa6b8'],
};
export const LIGHT = {
  bg: '#ffffff', panel: '#f5f6f8', grid: '#e4e7ec', laneAlt: '#fafbfc', text: '#1b2230', dim: '#6b7585', axis: '#4a5565',
  sev: ['#9aa6b8', '#5f86b8', '#2f8fb5', '#c9951c', '#d96a14', '#d12f2c'],
  support: '#0f9d78', contradict: '#c22fb0', cited: '#000000', select: '#b58900', conflict: '#d10000',
  edge: '#465873', hot: '#000000', prov: '#a86a00', fresh: '#007f8c', supplied: '#b5470f',
  status: { confirmed: '#c62828', disputed: '#8e24aa', likely: '#d9730d', suspected: '#a67c00', 'not-assessable': '#5f6b7a', 'no-evidence': '#9aa6b8', cleared: '#12805c' }, gapDeclared: '#d12f2c', gapBenign: '#5b6f96', gapDetected: '#c9951c', group: ['#5f86b8', '#0f9d78', '#c9951c', '#8a4fd6', '#2f8fb5', '#d96a14', '#6b7585'],
};

/**
 * Gap colour by what is known about the cause:
 *   tamper (someone destroyed or disabled the evidence)  red, and only when stated
 *   any other declared cause, or none given  blue-grey
 *   detected (nobody declared it)  amber
 */
export function gapColor(th, g) { return g.kind === 'detected' ? th.gapDetected : g.cause === 'tamper' ? th.gapDeclared : th.gapBenign; }
export const GAP_LABEL = { tamper: 'DESTROYED', outage: 'OUTAGE', retention: 'EXPIRED', offline: 'OFFLINE', 'not-collected': 'NEVER COLLECTED', rollback: 'ROLLED BACK', unknown: 'CAUSE UNKNOWN' };
export function gapLabel(g) { return g.kind === 'detected' ? 'UNEXPLAINED SILENCE' : GAP_LABEL[g.cause] || 'NO EVIDENCE'; }

export function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
