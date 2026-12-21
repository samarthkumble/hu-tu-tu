// Scores the umpire.
//
//   npm run eval -- umpire-test-*.json
//       Summarises Umpire Test exports (from the app's "Export results").
//
//   npm run eval -- --paced <practical-export.json> [--only P01,P02]
//       Replays REAL chest traces recorded with SmartSpectra on a laptop
//       webcam while someone breathed with a pacer at 6, 10 and 15 breaths a
//       minute, and checks the chest witness against the pacer: does it see
//       each breath in, and does it stay quiet otherwise? (No chanting in
//       these recordings, so this tests the chest witness alone.)
import { readFileSync } from 'node:fs';
import { Umpire } from '../src/umpire.js';
import { breathAmplitude } from '../src/calibrate.js';

const args = process.argv.slice(2);

if (args[0] === '--paced') paced(args[1], args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null);
else tests(args);

function tests(files) {
  if (!files.length) { console.log('usage: npm run eval -- umpire-test-*.json   |   npm run eval -- --paced export.json'); return; }
  const R = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).results.map((r) => ({ ...r, file: f })));
  const cues = R.filter((r) => r.kind === 'cue'), ctrl = R.filter((r) => r.kind === 'control');
  const caught = cues.filter((r) => r.verdict === 'caught');
  const any = cues.filter((r) => r.verdict.startsWith('caught'));
  const lat = any.map((r) => r.latencyMs).sort((a, b) => a - b);
  const q = (p) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(p * lat.length))] : '—');
  console.log(`\nUmpire test: ${files.length} file(s), ${R.length} trials`);
  console.table({
    'breathe-in cues caught as out: breath': `${caught.length} / ${cues.length}`,
    'cues caught as out: chant stopped': `${any.length - caught.length} / ${cues.length}`,
    'cues missed': `${cues.filter((r) => r.verdict === 'missed').length} / ${cues.length}`,
    'out before the cue (false)': `${cues.filter((r) => r.verdict === 'early-out').length} / ${cues.length}`,
    'control trials called out (false)': `${ctrl.filter((r) => r.verdict === 'false-out').length} / ${ctrl.length}`,
    'cue → call, median ms (incl. reaction)': q(0.5),
    'cue → call, 90th pct ms': q(0.9),
    'third-umpire reviews': R.reduce((s, r) => s + (r.reviews || 0), 0),
  });
}

function paced(file, only) {
  const d = JSON.parse(readFileSync(file, 'utf8'));
  const rows = [];
  for (const s of d.sessions || []) {
    if (s.protocol !== 'breathing' || (only && !only.includes(s.participant))) continue;
    const up = s.samples.upper;
    const settle = s.phases.find((p) => p.kind === 'settle');
    const val = s.validation.map(([t, c]) => [t * 1000, c]);
    const cal = breathAmplitude(up.filter(([t]) => t >= settle.start && t < settle.end).map(([t, v]) => [t * 1000, v]), { validation: val });
    for (const ph of s.phases.filter((p) => p.kind === 'pace')) {
      const u = new Umpire({ breathAmp: cal.amp, useTalk: false });
      u.reset(ph.start * 1000);
      const ev = [
        ...up.filter(([t]) => t >= ph.start && t < ph.end).map(([t, v]) => [t, 0, v]),
        ...s.validation.filter(([t]) => t >= ph.start && t < ph.end).map(([t, c]) => [t, 1, c]),
      ].sort((a, b) => a[0] - b[0]);
      for (const [t, k, x] of ev) { if (k === 0) u.feedTrace(t * 1000, x); else u.feedValidation(t * 1000, x); u.tick(t * 1000); if (u.state === 'out') u.state = 'ok'; }
      const rises = u.events.filter((e) => e.kind === 'chest-rise').map((e) => e.t / 1000 - ph.start);
      const period = 60 / ph.rate;
      const expected = Math.floor((ph.end - ph.start - 1) / period); // skip the settle second
      rows.push({
        who: s.participant, pacer: ph.rate, 'breaths (pacer)': expected, 'inhales seen': rises.length,
        'ratio': (rises.length / expected).toFixed(2), 'cal amp': cal.amp?.toFixed(2) ?? 'none',
        glitches: u.events.filter((e) => e.kind === 'glitch').length,
      });
    }
  }
  console.log('\nChest witness on real SmartSpectra traces (paced breathing, no chanting):');
  console.table(rows);
  console.log('A ratio near 1.00 means one call per real breath in: no misses, no extra calls.');
}
