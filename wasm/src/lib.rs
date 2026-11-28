//! Stateless kernels over caller-owned memory. The JS wrapper (src/engine/wasm-engine.js)
//! allocates buffers with `tp_alloc`, copies columns in once, and passes pointers.
//! Every kernel must match src/engine/js-engine.js bit for bit.
#![allow(clippy::missing_safety_doc, clippy::too_many_arguments)]

use core::slice::{from_raw_parts as rd, from_raw_parts_mut as wr};
use std::alloc::{alloc, dealloc, Layout};

#[no_mangle]
pub unsafe extern "C" fn tp_alloc(bytes: usize) -> *mut u8 {
    alloc(Layout::from_size_align_unchecked(bytes.max(8), 8))
}

#[no_mangle]
pub unsafe extern "C" fn tp_free(ptr: *mut u8, bytes: usize) {
    dealloc(ptr, Layout::from_size_align_unchecked(bytes.max(8), 8))
}

/// Stable sort permutation of f64 keys (ties keep index order), plus the sorted keys.
#[no_mangle]
pub unsafe extern "C" fn tp_sort(n: usize, keys: *const f64, order: *mut u32, sorted: *mut f64) {
    let keys = rd(keys, n);
    let order = wr(order, n);
    let sorted = wr(sorted, n);
    // Same key mapping as the JS radix sort: IEEE-754 bits to unsigned order.
    let mut pairs: Vec<(u64, u32)> = keys
        .iter()
        .enumerate()
        .map(|(i, k)| {
            let b = k.to_bits();
            (if b >> 63 == 1 { !b } else { b | (1 << 63) }, i as u32)
        })
        .collect();
    pairs.sort_unstable();
    for (k, (_, i)) in pairs.iter().enumerate() {
        order[k] = *i;
        sorted[k] = keys[*i as usize];
    }
}

#[inline]
fn lower_bound(a: &[f64], x: f64) -> usize {
    let (mut lo, mut hi) = (0usize, a.len());
    while lo < hi {
        let m = (lo + hi) >> 1;
        if a[m] < x { lo = m + 1 } else { hi = m }
    }
    lo
}

const NO: u32 = 0xffff_ffff;

/// Time-ordered copies of the per-event columns (built once per load).
#[no_mangle]
pub unsafe extern "C" fn tp_gather_static(
    n: usize, order: *const u32, t_min: *const f64, t_max: *const f64, flags: *const u8, sev: *const u8,
    s_mid: *mut f64, s_fs: *mut u8,
) {
    let (order, t_min, t_max, flags, sev) = (rd(order, n), rd(t_min, n), rd(t_max, n), rd(flags, n), rd(sev, n));
    let (s_mid, s_fs) = (wr(s_mid, n), wr(s_fs, n));
    for k in 0..n {
        let i = order[k] as usize;
        s_mid[k] = (t_min[i] + t_max[i]) * 0.5;
        s_fs[k] = (flags[i] & 1) | (sev[i] << 1);
    }
}

/// Effective lane per sorted row; hidden, masked and wide rows become NO.
#[no_mangle]
pub unsafe extern "C" fn tp_gather_lanes(
    n: usize, order: *const u32, lane: *const u32, mask: *const u8, is_wide: *const u8, n_lanes: usize, s_lane: *mut u32,
) {
    let (order, lane, is_wide) = (rd(order, n), rd(lane, n), rd(is_wide, n));
    let mask = if mask.is_null() { None } else { Some(rd(mask, n)) };
    let s_lane = wr(s_lane, n);
    for k in 0..n {
        let i = order[k] as usize;
        let l = lane[i];
        let hidden = l as usize >= n_lanes || is_wide[i] != 0 || mask.map_or(false, |m| m[i] == 0);
        s_lane[k] = if hidden { NO } else { l };
    }
}

#[no_mangle]
pub unsafe extern "C" fn tp_aggregate(
    n: usize, s_min: *const f64, s_mid: *const f64, s_lane: *const u32, s_fs: *const u8,
    t_min: *const f64, t_max: *const f64, lane: *const u32, flags: *const u8, sev: *const u8, mask: *const u8,
    wide: *const u32, n_wide: usize, max_dur: f64, t0: f64, t1: f64, bins: usize, n_lanes: usize,
    total: *mut u32, inferred: *mut u32, peak: *mut u8,
) {
    let (s_min, s_mid, s_lane, s_fs) = (rd(s_min, n), rd(s_mid, n), rd(s_lane, n), rd(s_fs, n));
    let (t_min, t_max, lane, flags, sev) = (rd(t_min, n), rd(t_max, n), rd(lane, n), rd(flags, n), rd(sev, n));
    let mask = if mask.is_null() { None } else { Some(rd(mask, n)) };
    let wide = rd(wide, n_wide);
    let cells = n_lanes * bins;
    let (total, inferred, peak) = (wr(total, cells), wr(inferred, cells), wr(peak, cells));
    total.fill(0);
    inferred.fill(0);
    peak.fill(0);
    let scale = bins as f64 / (t1 - t0);
    let mut k = lower_bound(s_min, t0 - max_dur);
    while k < n && s_min[k] < t1 {
        let l = s_lane[k];
        let mid = s_mid[k];
        if l != NO && mid >= t0 && mid < t1 {
            let mut b = ((mid - t0) * scale).floor() as usize;
            if b >= bins { b = bins - 1; }
            let o = l as usize * bins + b;
            let fs = s_fs[k];
            total[o] += 1;
            if fs & 1 != 0 { inferred[o] += 1; }
            if fs >> 1 > peak[o] { peak[o] = fs >> 1; }
        }
        k += 1;
    }
    for &w in wide {
        let i = w as usize;
        let l = lane[i] as usize;
        if l >= n_lanes || mask.map_or(false, |m| m[i] == 0) { continue; }
        let mid = (t_min[i] + t_max[i]) * 0.5;
        if mid < t0 || mid >= t1 { continue; }
        let mut b = ((mid - t0) * scale).floor() as usize;
        if b >= bins { b = bins - 1; }
        let o = l * bins + b;
        total[o] += 1;
        if flags[i] & 1 != 0 { inferred[o] += 1; }
        if sev[i] > peak[o] { peak[o] = sev[i]; }
    }
}

/// Fixed-resolution histogram over the whole range (base_bins per lane).
#[no_mangle]
pub unsafe extern "C" fn tp_base_build(
    n: usize, t_min: *const f64, t_max: *const f64, lane: *const u32, flags: *const u8, sev: *const u8, mask: *const u8,
    n_lanes: usize, base_lo: f64, base_w: f64, base_bins: usize, total: *mut u32, inferred: *mut u32, peak: *mut u8,
) {
    let (t_min, t_max, lane, flags, sev) = (rd(t_min, n), rd(t_max, n), rd(lane, n), rd(flags, n), rd(sev, n));
    let mask = if mask.is_null() { None } else { Some(rd(mask, n)) };
    let cells = n_lanes * base_bins;
    let (total, inferred, peak) = (wr(total, cells), wr(inferred, cells), wr(peak, cells));
    total.fill(0);
    inferred.fill(0);
    peak.fill(0);
    for i in 0..n {
        let l = lane[i] as usize;
        if l >= n_lanes || mask.map_or(false, |m| m[i] == 0) { continue; }
        let j = (((t_min[i] + t_max[i]) * 0.5 - base_lo) / base_w).floor();
        let j = if j < 0.0 { 0 } else if j as usize >= base_bins { base_bins - 1 } else { j as usize };
        let o = l * base_bins + j;
        total[o] += 1;
        if flags[i] & 1 != 0 { inferred[o] += 1; }
        if sev[i] > peak[o] { peak[o] = sev[i]; }
    }
}

/// Resample the base histogram into display bins. Cost is independent of event count.
#[no_mangle]
pub unsafe extern "C" fn tp_base_resample(
    n_lanes: usize, base_lo: f64, base_w: f64, base_bins: usize, b_total: *const u32, b_inferred: *const u32, b_peak: *const u8,
    t0: f64, t1: f64, bins: usize, total: *mut u32, inferred: *mut u32, peak: *mut u8,
) {
    let bc = n_lanes * base_bins;
    let (bt, bi, bp) = (rd(b_total, bc), rd(b_inferred, bc), rd(b_peak, bc));
    let cells = n_lanes * bins;
    let (total, inferred, peak) = (wr(total, cells), wr(inferred, cells), wr(peak, cells));
    total.fill(0);
    inferred.fill(0);
    peak.fill(0);
    let scale = bins as f64 / (t1 - t0);
    let j0 = ((t0 - base_lo) / base_w).floor().max(0.0) as usize;
    let j1 = (((t1 - base_lo) / base_w).ceil().max(0.0) as usize).min(base_bins - 1);
    let mut j = j0;
    while j <= j1 {
        let ctr = base_lo + (j as f64 + 0.5) * base_w;
        if ctr >= t0 && ctr < t1 {
            let mut b = ((ctr - t0) * scale).floor() as usize;
            if b >= bins { b = bins - 1; }
            for l in 0..n_lanes {
                let v = bt[l * base_bins + j];
                if v == 0 { continue; }
                let o = l * bins + b;
                total[o] += v;
                inferred[o] += bi[l * base_bins + j];
                if bp[l * base_bins + j] > peak[o] { peak[o] = bp[l * base_bins + j]; }
            }
        }
        j += 1;
    }
}

/// Per-lane index by counting sort: lane_start has n_lanes + 2 slots, lane_rows holds sorted-row ids.
#[no_mangle]
pub unsafe extern "C" fn tp_lane_index(n: usize, s_lane: *const u32, n_lanes: usize, lane_start: *mut u32, lane_rows: *mut u32) {
    let s_lane = rd(s_lane, n);
    let (start, rows) = (wr(lane_start, n_lanes + 2), wr(lane_rows, n));
    start.fill(0);
    for &e in s_lane { if e != NO { start[e as usize + 2] += 1; } }
    for l in 0..n_lanes { start[l + 2] += start[l + 1]; }
    for (k, &e) in s_lane.iter().enumerate() {
        if e != NO { rows[start[e as usize + 1] as usize] = k as u32; start[e as usize + 1] += 1; }
    }
}

/// Returns the number of matches; only the first `cap` are written.
#[no_mangle]
pub unsafe extern "C" fn tp_query(
    n: usize, order: *const u32, s_min: *const f64, t_min: *const f64, t_max: *const f64,
    lane: *const u32, mask: *const u8, lane_start: *const u32, lane_rows: *const u32, wide: *const u32, n_wide: usize,
    max_dur: f64, t0: f64, t1: f64, lane_detail: *const u8, n_lanes: usize, out: *mut u32, cap: usize,
) -> usize {
    let (order, s_min, t_min, t_max, lane) = (rd(order, n), rd(s_min, n), rd(t_min, n), rd(t_max, n), rd(lane, n));
    let (start, rows, detail) = (rd(lane_start, n_lanes + 2), rd(lane_rows, n), rd(lane_detail, n_lanes));
    let mask = if mask.is_null() { None } else { Some(rd(mask, n)) };
    let wide = rd(wide, n_wide);
    let out = wr(out, cap);
    let mut count = 0usize;
    let from = t0 - max_dur;
    for l in 0..n_lanes {
        if detail[l] == 0 { continue; }
        let (mut lo, end) = (start[l] as usize, start[l + 1] as usize);
        let mut hi = end;
        while lo < hi {
            let m = (lo + hi) >> 1;
            if s_min[rows[m] as usize] < from { lo = m + 1 } else { hi = m }
        }
        for &k in &rows[lo..end] {
            let k = k as usize;
            if s_min[k] > t1 { break; }
            let i = order[k] as usize;
            if t_max[i] < t0 { continue; }
            if count < cap { out[count] = i as u32; }
            count += 1;
        }
    }
    for &w in wide {
        let i = w as usize;
        let l = lane[i] as usize;
        if l >= n_lanes || detail[l] == 0 || mask.map_or(false, |m| m[i] == 0) || t_max[i] < t0 || t_min[i] > t1 { continue; }
        if count < cap { out[count] = i as u32; }
        count += 1;
    }
    count
}

#[no_mangle]
pub unsafe extern "C" fn tp_pack(
    m: usize, idx: *const u32, n: usize, t_min: *const f64, t_max: *const f64, lane: *const u32,
    n_lanes: usize, pad: f64, max_rows: usize, rows: *mut u8,
) {
    let (idx, t_min, t_max, lane) = (rd(idx, m), rd(t_min, n), rd(t_max, n), rd(lane, n));
    let rows = wr(rows, m);
    let mut ends = vec![f64::NEG_INFINITY; n_lanes * max_rows];
    for k in 0..m {
        let i = idx[k] as usize;
        let base = lane[i] as usize * max_rows;
        let a = t_min[i];
        let (mut best, mut best_end, mut r) = (0usize, f64::INFINITY, 0usize);
        while r < max_rows {
            let e = ends[base + r];
            if e + pad <= a { break; }
            if e < best_end { best_end = e; best = r; }
            r += 1;
        }
        if r == max_rows { r = best; }
        rows[k] = r as u8;
        if t_max[i] > ends[base + r] { ends[base + r] = t_max[i]; }
    }
}

/// Difference-constraint propagation. Returns passes used, negated if not converged.
#[no_mangle]
pub unsafe extern "C" fn tp_solve(
    m: usize, a: *const u32, b: *const u32, min_gap: *const f64, max_gap: *const f64,
    n: usize, t_min: *mut f64, t_max: *mut f64, max_passes: i32,
) -> i32 {
    let (ea, eb, g_min, g_max) = (rd(a, m), rd(b, m), rd(min_gap, m), rd(max_gap, m));
    let (t_min, t_max) = (wr(t_min, n), wr(t_max, n));
    let (mut passes, mut changed) = (0i32, true);
    while changed && passes < max_passes {
        changed = false;
        passes += 1;
        for e in 0..m {
            let (a, b, g, gg) = (ea[e] as usize, eb[e] as usize, g_min[e], g_max[e]);
            let v = t_min[a] + g;
            if t_min[b] < v { t_min[b] = v; changed = true; }
            let v = t_max[b] - g;
            if t_max[a] > v { t_max[a] = v; changed = true; }
            if gg != f64::INFINITY {
                let v = t_max[a] + gg;
                if t_max[b] > v { t_max[b] = v; changed = true; }
                let v = t_min[b] - gg;
                if t_min[a] < v { t_min[a] = v; changed = true; }
            }
        }
    }
    if changed { -passes } else { passes }
}
