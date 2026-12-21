// Raid physics and scoring. Pure logic: no DOM, no SDK, unit-tested.
//
// Court (metres), PKL-style, seen from above. Your half is on the left,
// the antis' half on the right. x = 0 is the midline.
//   baulk line  x = 3.75   (you must cross it, or touch an anti, for a valid raid)
//   bonus line  x = 4.75   (touch it with 6+ antis on court for a bonus point)
//   end line    x = 6.5
//   width       y = 0 … 10

export const COURT = { half: 6.5, width: 10, baulk: 3.75, bonus: 4.75 };
export const RAID_MS = 30000;

// Antis' strength. Tuned by scripts/balance.mjs so that simulated raids end
// the way real Pro Kabaddi raids do (see PKL_RAIDS below).
export const TUNING = {
  raiderSpeed: 3.0,   // m/s
  antiSpeed: 2.4,     // positioning speed
  tackleSpeed: 3.4,   // the burst when they go for the tackle
  chaseRadius: 2.6,   // tacklers come from within this (+1.5 m) once it's on
  chasers: 3,         // how many antis go for the tackle
  evadeRadius: 6.5,   // antis back away from an uncommitted raider inside this
  evadeSpeed: 1.6,    // … at this multiple of their positioning speed
  ambush: 0,          // … unless the raider wanders this close
  lane: 2.4,          // how far an anti slides sideways out of their spot
  tagDist: 0.25,
  holdDist: 0.5,
  grip: 0.95,         // chance an anti who reaches you gets a hold
  holdSlow: [1, 0.35, 0.12, 0], // raider speed with 0/1/2/3+ antis holding
};

// Real Pro Kabaddi raid outcomes (successful / empty / raider out).
// 653 PKL matches over 7 seasons: 34.04% successful, 43.35% empty (Notational
// Analysis of Pro Kabaddi League, 2023). Team all-season totals on myKhel
// agree: e.g. Bengaluru Bulls 10,305 raids = 36.1% / 39.1% / 24.8%.
export const PKL_RAIDS = { successful: 0.3404, empty: 0.4335, out: 0.2261 };

// Seven antis in a classic formation: corners, covers, centre.
const FORMATION = [
  [5.9, 1.1], [5.4, 2.6], [5.1, 4.2], [5.0, 5.8], [5.1, 7.4], [5.4, 8.9], [6.2, 5.0],
];

export function newMatch({ raids = 7 } = {}) {
  return {
    raidNo: 0,
    raidsTotal: raids,
    you: 0,
    antis: 0,
    onCourt: FORMATION.map((_, i) => i), // which antis are still in
    emptyRaids: 0,                       // two empty raids → do-or-die
    history: [],
  };
}

export function newRaid(match) {
  const doOrDie = match.emptyRaids >= 2;
  return {
    t: 0,
    phase: 'ready',          // ready → raiding → done
    raider: { x: -0.8, y: COURT.width / 2, fx: 1, fy: 0 },
    trail: [],
    flashes: [],
    tackleOn: false,
    antis: FORMATION.map(([x, y], i) => ({
      id: i, x, y, home: [x, y], in: match.onCourt.includes(i), touched: false, holding: false,
    })),
    crossedBaulk: false,
    bonus: false,
    held: 0,
    doOrDie,
    result: null,
    paused: false,
  };
}

// Tackles aren't certain: when an anti reaches you, they get a grip with
// probability TUNING.grip; a missed grip shakes them off for a second.
let rand = Math.random;
export function setRandom(fn) { rand = fn; }

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Step the raid by dt ms. input = {dx, dy} in -1..1. call = umpire call.
// Returns the raid (mutated) for convenience.
export function step(raid, match, dt, input, call, pace = 1) {
  if (raid.phase === 'done') return raid;

  if (raid.phase === 'ready') {
    // Rule: the cant must begin before you touch their court.
    const wantsIn = input.dx > 0;
    const mayEnter = call.state === 'ok' && call.chanting;
    if (wantsIn && !mayEnter) {
      raid.waitingForCant = true;
      return raid;
    }
    raid.waitingForCant = false;
  }

  // Third umpire is looking: freeze everything, nobody is out.
  raid.paused = call.state === 'review';
  if (raid.paused) return raid;

  const s = (dt / 1000) * pace; // movement speeds scale with your breath; the 30 s clock doesn't
  const r = raid.raider;
  const holders = raid.antis.filter((a) => a.in && a.holding).length;
  const slow = TUNING.holdSlow[Math.min(holders, 3)];
  const len = Math.hypot(input.dx, input.dy) || 1;
  r.x += (input.dx / len) * TUNING.raiderSpeed * slow * s * (input.dx || input.dy ? 1 : 0);
  r.y += (input.dy / len) * TUNING.raiderSpeed * slow * s * (input.dx || input.dy ? 1 : 0);
  r.x = clamp(r.x, -1.2, COURT.half);
  r.y = clamp(r.y, 0.2, COURT.width - 0.2);
  if (input.dx || input.dy) { r.fx = input.dx / len; r.fy = input.dy / len; r.stride = (r.stride || 0) + TUNING.raiderSpeed * slow * s; }

  if (raid.phase === 'ready' && r.x > 0) raid.phase = 'raiding';
  if (raid.phase !== 'raiding') return raid;

  raid.t += dt;
  if (!raid.trail.length || raid.t - raid.trail.at(-1).t > 70) {
    raid.trail.push({ x: r.x, y: r.y, t: raid.t });
    if (raid.trail.length > 24) raid.trail.shift();
  }
  if (r.x >= COURT.baulk) raid.crossedBaulk = true;
  const inCount = raid.antis.filter((a) => a.in).length;
  // Bonus: like PKL, it has to be deliberate. Stay past the bonus line for
  // 0.4 s with no anti within 1.5 m (in kabaddi: one foot in the air, the
  // other on the line; you can't do that with someone in your face).
  const contested = raid.antis.some((a) => a.in && dist(a, r) < 1.5);
  if (r.x >= COURT.bonus && inCount >= 6 && !raid.tackleOn && holders === 0 && !contested) { raid.bonusMs = (raid.bonusMs || 0) + dt; if (raid.bonusMs >= 400) raid.bonus = true; }
  else raid.bonusMs = 0;

  // Tags.
  for (const a of raid.antis) {
    if (a.in && !a.touched && dist(a, r) <= TUNING.tagDist) { a.touched = true; raid.flashes.push({ x: a.x, y: a.y, t: raid.t }); }
  }

  // Antis defend like real ones: they step away from a raider who hasn't
  // committed (nobody wants to be touched), and the nearest few rush in for
  // the tackle once you've touched someone or turned for home from deep.
  const live = raid.antis.filter((a) => a.in).sort((p, q) => dist(p, r) - dist(q, r));
  const anyTouched = raid.antis.some((a) => a.touched);
  const turning = input.dx < -0.2 && r.x > COURT.bonus - 0.2; // turned for home from deep
  if (anyTouched || turning) raid.tackleOn = true;
  live.forEach((a, k) => {
    const d0 = dist(a, r);
    const chase = (raid.tackleOn && k < TUNING.chasers + 1 && d0 < TUNING.chaseRadius + 1.5)
               || (k < TUNING.chasers && d0 < TUNING.ambush); // a raider who wanders too close gets jumped
    let target, sp;
    if (chase) { target = { x: r.x, y: r.y }; sp = raid.tackleOn ? TUNING.tackleSpeed : TUNING.antiSpeed; }
    else if (d0 < TUNING.evadeRadius && r.x > 0) {
      // step back and slide sideways, but keep to your own lane in the chain
      const ex = (a.x - r.x) / (d0 || 1), ey = (a.y - r.y) / (d0 || 1);
      target = { x: Math.min(COURT.half - 0.35, a.x + ex), y: clamp(a.y + ey * 1.4, a.home[1] - TUNING.lane, a.home[1] + TUNING.lane) };
      sp = TUNING.antiSpeed * TUNING.evadeSpeed;
    } else { target = { x: a.home[0], y: a.home[1] }; sp = TUNING.antiSpeed * 0.6; }
    const d = Math.hypot(target.x - a.x, target.y - a.y);
    if (d > 0.05) {
      a.x += ((target.x - a.x) / d) * Math.min(d, sp * s);
      a.y += ((target.y - a.y) / d) * Math.min(d, sp * s);
      a.stride = (a.stride || 0) + Math.min(d, sp * s);
    }
    // antis don't stand on top of each other
    for (const b of live) {
      if (b === a || a.holding) continue;
      const dd = dist(a, b);
      if (dd < 0.85 && dd > 0) { a.x += ((a.x - b.x) / dd) * (0.85 - dd) * 0.5; a.y += ((a.y - b.y) / dd) * (0.85 - dd) * 0.5; }
    }
    a.x = clamp(a.x, 0.15, COURT.half - 0.3);
    a.y = clamp(a.y, 0.8, COURT.width - 0.8);
    a.chasing = chase;
    const contact = chase && dist(a, r) <= TUNING.holdDist && r.x > 0;
    if (contact && !a.holding && !(a.shakenUntil > raid.t)) {
      if (rand() < TUNING.grip) a.holding = true; else { a.shakenUntil = raid.t + 1000; a.holding = false; }
    } else if (!contact) a.holding = false;
  });

  // Outcomes.
  if (call.state === 'out') return finish(raid, match, 'cant-lost', call.reason);
  if (raid.t >= RAID_MS) return finish(raid, match, 'time');
  if (r.x <= 0) return finish(raid, match, 'home');
  return raid;
}

export function finish(raid, match, how, reason = null) {
  raid.phase = 'done';
  const touched = raid.antis.filter((a) => a.in && a.touched);
  const holders = raid.antis.filter((a) => a.in && a.holding);
  let you = 0, antis = 0;
  const out = [];
  if (how === 'home') {
    you = touched.length + (raid.bonus ? 1 : 0);
    out.push(...touched.map((a) => a.id));
    if (!touched.length && !raid.crossedBaulk) { antis += 1; how = 'baulk'; }
  } else {
    // Cant lost or clock ran out in their half: you are out.
    antis = 1;
    if (raid.bonus) you += 1;
    if (holders.length && raid.antis.filter((a) => a.in).length <= 3) antis += 1; // super tackle
  }
  if (raid.doOrDie && you === 0 && how === 'home') { antis = 1; how = 'do-or-die-empty'; }
  match.you += you;
  match.antis += antis;
  match.onCourt = match.onCourt.filter((id) => !out.includes(id));
  let allOut = false;
  if (match.onCourt.length === 0) {
    allOut = true;
    match.you += 2;
    match.onCourt = FORMATION.map((_, i) => i);
  }
  match.emptyRaids = you === 0 && how === 'home' ? match.emptyRaids + 1 : 0;
  if (raid.doOrDie) match.emptyRaids = 0;
  raid.result = { how, reason, you, antis, touched: touched.length, bonus: raid.bonus, allOut, ms: raid.t };
  match.history.push(raid.result);
  match.raidNo += 1;
  return raid;
}

// One-switch mode: the raider runs itself, so the whole game can be played
// with breath plus ONE input (a key, a click, or an accessibility switch).
// The raider goes for the nearest anti it can reach; pressing the switch,
// or any touch, turns it for home. It dodges along the side away from the
// antis on the way back. Your breath still decides everything.
export function autopilot(raid, { turnHome = false } = {}) {
  const r = raid.raider;
  if (raid.phase === 'ready') return { dx: 1, dy: 0 };
  const live = raid.antis.filter((a) => a.in);
  const touchedAny = raid.antis.some((a) => a.touched);
  if (turnHome || touchedAny) raid.homeward = true;
  if (raid.homeward) {
    const near = live.filter((a) => Math.hypot(a.x - r.x, a.y - r.y) < 2.2);
    let dy = 0;
    if (near.length) {
      const cy = near.reduce((s, a) => s + a.y, 0) / near.length;
      dy = r.y >= cy ? 0.6 : -0.6;
      if (r.y < 1 && dy < 0) dy = 0.6;
      if (r.y > 9 && dy > 0) dy = -0.6;
    }
    return { dx: -1, dy };
  }
  // Heading in: the bonus line first if it's on, else the nearest anti.
  const target = live.length
    ? live.reduce((b, a) => (Math.hypot(a.x - r.x, a.y - r.y) < Math.hypot(b.x - r.x, b.y - r.y) ? a : b))
    : { x: 4, y: 5 };
  const dx = target.x - r.x, dy = target.y - r.y, d = Math.hypot(dx, dy) || 1;
  return { dx: dx / d, dy: dy / d };
}

export function matchOver(match) {
  return match.raidNo >= match.raidsTotal;
}
