// Calibration ("the toss"). Pure functions, unit-tested.
//
// Every chest moves a different amount on camera, so before the first raid
// we watch three ordinary breaths and learn how big *your* breath looks.
// The umpire then calls an inhale only when the chest rises by a good
// fraction of that.

export function smooth(samples, alpha = 0.35) {
  const out = [];
  let e = null;
  for (const [t, v] of samples) {
    e = e == null ? v : e + alpha * (v - e);
    out.push([t, e]);
  }
  return out;
}

// Turning points with hysteresis: a peak or trough only counts once the
// trace has moved `minSwing` away from it. Returns [{t, v, kind}].
export function turningPoints(samples, minSwing) {
  const pts = [];
  if (samples.length < 3) return pts;
  let dir = 0; // +1 rising, -1 falling
  let ext = samples[0];
  for (const s of samples) {
    if (dir >= 0) {
      if (s[1] > ext[1]) ext = s;
      else if (ext[1] - s[1] >= minSwing) {
        if (dir === 1) pts.push({ t: ext[0], v: ext[1], kind: 'peak' });
        dir = -1; ext = s;
      }
      if (dir === 0 && s[1] - samples[0][1] >= minSwing) dir = 1;
    } else {
      if (s[1] < ext[1]) ext = s;
      else if (s[1] - ext[1] >= minSwing) {
        pts.push({ t: ext[0], v: ext[1], kind: 'trough' });
        dir = 1; ext = s;
      }
    }
  }
  return pts;
}

export function median(xs) {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

// Breath amplitude from ~15 s of normal breathing.
// Returns { amp, breaths, ok, why }.
export function percentile(xs, p) {
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))];
}

// Real webcam traces jump and then slowly decay back after someone shifts
// (the SDK flags most of these with a "movement"/"no face" status), so the
// warm-up ignores samples from a hard status until `afterMs` after it clears.
export const HARD = new Set([1, 2, 7, 10, 12]);
export function cleanTrace(trace, validation = [], { afterMs = 5000 } = {}) {
  const bad = [];
  let start = null;
  for (const [t, c] of validation) {
    if (HARD.has(c)) { if (start == null) start = t; }
    else if (start != null) { bad.push([start, t + afterMs]); start = null; }
  }
  if (start != null) bad.push([start, Infinity]);
  return trace.filter(([t]) => !bad.some(([x, y]) => t >= x && t < y));
}

export function breathAmplitude(trace, { minBreaths = 2, skipMs = 2000, validation = [] } = {}) {
  // Skip the first seconds, drop samples near hard camera statuses, then
  // judge the range robustly (5th–95th percentile).
  const t0 = trace.length ? trace[0][0] + skipMs : 0;
  const tr = cleanTrace(trace.filter(([t]) => t >= t0), validation);
  if (tr.length < 50) return { amp: null, breaths: 0, ok: false, why: 'too-few-samples' };
  const s = smooth(tr);
  const vals = s.map((x) => x[1]);
  const range = percentile(vals, 0.95) - percentile(vals, 0.05);
  if (!(range > 0)) return { amp: null, breaths: 0, ok: false, why: 'flat' };
  const pts = turningPoints(s, range * 0.25);
  let swings = [];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i - 1].kind === 'trough' && pts[i].kind === 'peak') swings.push(pts[i].v - pts[i - 1].v);
  }
  // Drop swings that are far bigger than the rest (someone shifted in the chair).
  const m0 = median(swings);
  if (m0 != null) swings = swings.filter((x) => x <= 2.5 * m0);
  const amp = median(swings);
  const ok = swings.length >= minBreaths && amp > 0;
  return { amp: ok ? amp : null, breaths: swings.length, ok, why: ok ? null : 'no-clear-breaths' };
}

// Did the talking witness hear a sustained chant? ratio of detected samples.
export function chantHeard(talking, t0, t1, need = 0.5) {
  const w = talking.filter(([t]) => t >= t0 && t <= t1);
  if (w.length < 10) return { ok: false, ratio: 0, why: 'no-samples' };
  const ratio = w.reduce((s, [, d]) => s + (d ? 1 : 0), 0) / w.length;
  return { ok: ratio >= need, ratio, why: ratio >= need ? null : 'quiet' };
}

// One-breath challenge self-check: after the chant ends, everyone takes a
// recovery breath. If the chest witness can't see THAT breath, it can't be
// trusted to see a gasp mid-raid, so the umpire switches it off.
export function recoveryBreathSeen(trace, tEnd, amp, { before = 1500, after = 3000, frac = 0.4 } = {}) {
  if (!amp) return false;
  const pre = trace.filter(([t]) => t >= tEnd - before && t <= tEnd).map(([, v]) => v);
  const post = trace.filter(([t]) => t > tEnd - 500 && t <= tEnd + after).map(([, v]) => v);
  if (pre.length < 5 || post.length < 5) return false;
  return Math.max(...post) - Math.min(...pre) >= frac * amp;
}

// Court pace from your one-breath cant: a raid has to fit in a breath, so a
// shorter breath gets a quicker court and a long one a slower, harder court.
// Fair for every pair of lungs.
export function paceFor(cantMs) {
  if (!cantMs) return 1;
  return Math.round(Math.max(0.8, Math.min(1.5, 11000 / Math.min(cantMs, 20000))) * 100) / 100;
}

// Turn calibration results into umpire options, with honest fallbacks:
// if a witness can't be trusted for this person and this camera, the
// umpire stops using it rather than guessing.
export function umpireConfig({ breath, chant, chestConfirmed = true, cantMs = null }) {
  const useChest = !!breath?.ok && chestConfirmed !== false;
  const useTalk = !!chant?.ok;
  return {
    breathAmp: useChest ? breath.amp : null,
    cantMs,
    pace: paceFor(cantMs),
    useChest,
    useTalk,
    mode: useChest && useTalk ? 'both' : useTalk ? 'chant-only' : useChest ? 'chest-only' : 'none',
  };
}
