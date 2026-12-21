// Synthetic SmartSpectra-like streams for tests and the demo.
// Rates and flicker match what the real SDK sent on a Windows laptop
// webcam: chest trace and talking flag at ~25 Hz, talking flips in short
// 30–100 ms runs.

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

// script: list of segments { kind: 'breathe'|'chant'|'gasp'|'silent', ms }
// returns { trace:[[t,v]], talking:[[t,0|1]], validation:[[t,code]], marks:[{t,kind}] }
export function synth(script, { hz = 25, amp = 6, noise = 0.25, flicker = 0.12, seed = 7, badAt = [] } = {}) {
  const r = rng(seed);
  const dt = 1000 / hz;
  const out = { trace: [], talking: [], validation: [], marks: [] };
  let t = 0, v = 0, phase = 0;
  for (const seg of script) {
    out.marks.push({ t, kind: seg.kind });
    const end = t + seg.ms;
    for (; t < end; t += dt) {
      if (seg.kind === 'breathe') { phase += (2 * Math.PI * (12 / 60) * dt) / 1000; v = (amp / 2) * Math.sin(phase); }
      if (seg.kind === 'chant') v -= (amp * 0.6 * dt) / 10000;          // slow exhale while chanting
      if (seg.kind === 'gasp') v += (amp * 0.9 * dt) / seg.ms;          // quick inhale
      if (seg.kind === 'silent') v += 0;
      const talking = seg.kind === 'chant' ? (r() > flicker ? 1 : 0) : (r() < 0.03 ? 1 : 0);
      const bad = badAt.some(([a, b]) => t >= a && t < b);
      out.validation.push([t, bad ? 12 : 0]);
      if (!bad) {
        out.trace.push([t, v + (r() - 0.5) * noise]);
        out.talking.push([t, talking]);
      }
    }
  }
  out.end = t;
  return out;
}

// Feed a synthetic stream through an umpire, ticking every frame.
export function run(umpire, s, { tickMs = 33 } = {}) {
  const ev = [
    ...s.trace.map(([t, v]) => [t, 'trace', v]),
    ...s.talking.map(([t, d]) => [t, 'talk', d]),
    ...s.validation.map(([t, c]) => [t, 'val', c]),
  ].sort((a, b) => a[0] - b[0]);
  const calls = [];
  let i = 0;
  for (let t = 0; t <= s.end; t += tickMs) {
    while (i < ev.length && ev[i][0] <= t) {
      const [ts, k, x] = ev[i++];
      if (k === 'trace') umpire.feedTrace(ts, x);
      else if (k === 'talk') umpire.feedTalking(ts, x);
      else umpire.feedValidation(ts, x);
    }
    const c = umpire.tick(t);
    calls.push({ t, ...c });
    if (c.state === 'out') break;
  }
  return calls;
}
