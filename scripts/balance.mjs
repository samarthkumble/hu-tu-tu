// Balances the antis against REAL Pro Kabaddi raid outcomes.
//
// No camera here: a simulated "club raider" plays thousands of raids. Each
// has a breath (cant) drawn from a spread of people, plays at the court
// pace the game would give that breath, picks targets, turns home with
// imperfect judgement, and loses the cant when the breath runs out.
// Then we compare how the raids end with PKL's real numbers.
//
//   node scripts/balance.mjs            check current TUNING against PKL
//   node scripts/balance.mjs --search   grid-search the antis' tuning
import { newMatch, newRaid, step, TUNING, PKL_RAIDS, COURT, setRandom } from '../src/game.js';
const COURT_BONUS = COURT.bonus;
import { paceFor } from '../src/calibrate.js';

export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const gauss = (r) => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

export function simulateRaid(r) {
  const cant = Math.min(25000, Math.max(5000, 12000 + 3500 * gauss(r)));   // people differ
  const breath = cant * Math.max(0.6, 0.9 + 0.15 * gauss(r));               // a raid's breath vs warm-up
  const pace = paceFor(cant);
  const turnAt = breath * (0.42 + 0.22 * r());                              // judgement
  // A realistic mix of raid intents: going for a touch, chasing the bonus,
  // or a safe "probe" raid (cross the baulk line, take a touch only if an
  // anti strays close, come back), which is where PKL's empty raids come from.
  const intent = r();
  const probe = intent < 0.45, bonusFirst = !probe && intent < 0.55, greedy = !probe && r() < 0.3;
  const m = newMatch(); const raid = newRaid(m);
  raid.raider.y = 1.5 + r() * 7;
  let t = 0, homeward = false, wob = 0;
  const OK = { state: 'ok', chanting: true, talkRatio: 1 };
  while (raid.phase !== 'done' && t < 40000) {
    const dt = 33; t += dt;
    const call = raid.phase === 'raiding' && raid.t >= breath ? { state: 'out', reason: 'breath', chanting: false } : OK;
    const rd = raid.raider;
    const touched = raid.antis.filter((a) => a.touched).length;
    if (raid.phase === 'raiding' && (raid.t > turnAt || (touched >= 1 && !greedy) || touched >= 2)) homeward = true;
    let dx, dy;
    if (probe && raid.phase === 'raiding' && !homeward) {
      const close = raid.antis.find((a) => a.in && !a.touched && a.x < COURT_BONUS && Math.hypot(a.x - rd.x, a.y - rd.y) < 0.9);
      if (close) { dx = close.x - rd.x; dy = close.y - rd.y; }
      else if (rd.x < 4.05) { dx = 1; dy = 0; }
      else { dx = 0; dy = Math.sin(raid.t / 500); if (raid.t > turnAt * 0.6) homeward = true; }
      if (touched >= 1) homeward = true;
    } else if (homeward) {
      const near = raid.antis.filter((a) => a.in && Math.hypot(a.x - rd.x, a.y - rd.y) < 2);
      const cy = near.length ? near.reduce((s, a) => s + a.y, 0) / near.length : rd.y;
      dx = -1; dy = near.length ? (rd.y >= cy ? 0.7 : -0.7) : 0;
    } else if (bonusFirst && !raid.bonus && raid.antis.filter((a) => a.in).length >= 6) {
      dx = 1; dy = 0;
    } else {
      const live = raid.antis.filter((a) => a.in && !a.touched);
      const tgt = live.reduce((b, a) => (Math.hypot(a.x - rd.x, a.y - rd.y) < Math.hypot(b.x - rd.x, b.y - rd.y) ? a : b), live[0] || { x: 4, y: 5 });
      dx = tgt.x - rd.x; dy = tgt.y - rd.y;
    }
    wob += (r() - 0.5) * 0.3; wob *= 0.9;                                     // human wobble
    step(raid, m, dt, { dx: dx + wob, dy: dy - wob }, call, pace);
  }
  const res = raid.result;
  const kind = res.you > 0 ? 'successful' : res.how === 'home' ? 'empty' : 'out';
  return { kind, points: res.you };
}

export function simulate(n = 4000, seed = 42) {
  const r = rng(seed);
  setRandom(rng(seed + 1));
  const c = { successful: 0, empty: 0, out: 0 }; let pts = 0;
  for (let i = 0; i < n; i++) { const x = simulateRaid(r); c[x.kind]++; pts += x.points; }
  return { successful: c.successful / n, empty: c.empty / n, out: c.out / n, pointsPerRaid: pts / n };
}

const err = (d) => (d.successful - PKL_RAIDS.successful) ** 2 + (d.empty - PKL_RAIDS.empty) ** 2 + (d.out - PKL_RAIDS.out) ** 2;
const pct = (x) => (x * 100).toFixed(1) + '%';

if (process.argv[1] && process.argv[1].endsWith('balance.mjs')) {
  if (process.argv.includes('--search')) {
    const base = { ...TUNING };
    let best = null;
    const HOLDS = [[1, 0.5, 0.28, 0.1], [1, 0.35, 0.12, 0]];
    for (const tackleSpeed of [3.0, 3.4, 3.8])
      for (const chasers of [2, 3])
        for (const ambush of [0, 0.6])
          for (const holdSlow of HOLDS)
            for (const evadeSpeed of [1.2, 1.4])
              for (const tagDist of [0.45, 0.55]) {
                const pick = { antiSpeed: 2.7, tackleSpeed, chasers, ambush, holdSlow, evadeSpeed, tagDist, evadeRadius: 1.8, chaseRadius: 3.2 };
                Object.assign(TUNING, base, pick);
                const d = simulate(700, 7);
                const e = err(d) + 0.02 * (d.pointsPerRaid - 0.42) ** 2;
                if (!best || e < best.e) best = { e, ...pick, d };
              }
    const { e, d: _d, ...pick } = best;
    Object.assign(TUNING, base, pick);
    console.log('best', best);
  }
  const d = simulate(6000, 42);
  console.log('\nRaid outcomes: simulated club raiders vs real Pro Kabaddi');
  console.table({
    'Hu-Tu-Tu (6,000 simulated raids)': { successful: pct(d.successful), empty: pct(d.empty), 'raider out': pct(d.out), 'points / raid': d.pointsPerRaid.toFixed(2) },
    'Pro Kabaddi (653 matches)': { successful: pct(PKL_RAIDS.successful), empty: pct(PKL_RAIDS.empty), 'raider out': pct(PKL_RAIDS.out), 'points / raid': '0.41 (PKL 5)' },
  });
  console.log('TUNING', JSON.stringify(TUNING));
}
