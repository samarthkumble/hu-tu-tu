// Canvas drawing: a PKL-style arena, the court, the players, and the
// umpire's evidence. Everything here is presentation; no game logic.
import { COURT, RAID_MS } from './game.js';

const C = {
  mat: '#1d63b5', matDark: '#174f91', line: '#f4f1e8', lobby: '#133f74',
  raider: '#ff7a1a', anti: '#14213a', antiRing: '#e8edf5',
  touched: '#ffd23f', hold: '#ff3b3b', text: '#f4f1e8', muted: '#9fb3cc',
  green: '#3ddc84', violet: '#7c4dff',
};
export const FONT = "Teko, Bahnschrift, 'Arial Narrow', system-ui, sans-serif";
// Teko is a tall condensed face: it needs about 1.3x the size of Bahnschrift to read the same.
const F = (w, px) => `${Math.min(700, w)} ${Math.round(px * 1.3)}px ${FONT}`;

// Court occupies the middle of the arena; metres → pixels.
export function courtTransform(w, h) {
  const padX = 30, padY = 78; // room for the LED boards above and below
  const sx = (w - padX * 2) / (COURT.half * 2);
  const sy = (h - padY * 2) / COURT.width;
  const s = Math.min(sx, sy);
  const ox = w / 2;
  const oy = (h - COURT.width * s) / 2;
  return { s, X: (x) => ox + x * s, Y: (y) => oy + y * s, ox, oy };
}

// ---- arena (drawn once, cached) ----
let arenaCache = null;
function arena(w, h, T) {
  if (arenaCache && arenaCache.w === w && arenaCache.h === h) return arenaCache.c;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#05070d'); bg.addColorStop(0.5, '#0b1220'); bg.addColorStop(1, '#05070d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  // crowd: thousands of tiny heads in the stands
  let s = 12345; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const top = T.Y(0) - 58, bot = T.Y(COURT.width) + 58;
  const left = T.X(-COURT.half) - 26, right = T.X(COURT.half) + 26;
  for (let i = 0; i < 3400; i++) {
    const zone = rnd();
    let x, y;
    if (zone < 0.35) { x = rnd() * w; y = rnd() * Math.max(0, top - 4); }
    else if (zone < 0.7) { x = rnd() * w; y = bot + 4 + rnd() * Math.max(0, h - bot - 4); }
    else if (zone < 0.85) { x = rnd() * Math.max(0, left); y = top + rnd() * (bot - top); }
    else { x = right + rnd() * Math.max(0, w - right); y = top + rnd() * (bot - top); }
    const hue = [20, 210, 330, 45, 190][Math.floor(rnd() * 5)];
    g.fillStyle = `hsla(${hue},${30 + rnd() * 40}%,${25 + rnd() * 30}%,${0.5 + rnd() * 0.5})`;
    g.beginPath(); g.arc(x, y, 1.6 + rnd() * 1.6, 0, Math.PI * 2); g.fill();
  }
  // floodlight pools
  for (const [x, y] of [[T.X(-COURT.half), T.Y(0)], [T.X(COURT.half), T.Y(0)], [T.X(-COURT.half), T.Y(COURT.width)], [T.X(COURT.half), T.Y(COURT.width)]]) {
    const r = g.createRadialGradient(x, y, 10, x, y, T.s * 6);
    r.addColorStop(0, 'rgba(120,170,255,.10)'); r.addColorStop(1, 'rgba(120,170,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }
  // the mat
  const L = T.X(-COURT.half), R = T.X(COURT.half), Tp = T.Y(0), B = T.Y(COURT.width);
  g.fillStyle = '#0d2747'; g.fillRect(L - 14, Tp - 14, R - L + 28, B - Tp + 28); // mat border
  g.fillStyle = C.matDark; g.fillRect(L, Tp, (R - L) / 2, B - Tp);
  g.fillStyle = C.mat; g.fillRect(T.X(0), Tp, (R - L) / 2, B - Tp);
  g.fillStyle = C.lobby;
  g.fillRect(L, Tp, R - L, 0.6 * T.s); g.fillRect(L, T.Y(COURT.width - 0.6), R - L, 0.6 * T.s);
  // foam tiles
  g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 1;
  for (let x = -COURT.half; x <= COURT.half + 0.01; x += 1) { g.beginPath(); g.moveTo(T.X(x), Tp); g.lineTo(T.X(x), B); g.stroke(); }
  for (let y = 0; y <= COURT.width + 0.01; y += 1) { g.beginPath(); g.moveTo(L, T.Y(y)); g.lineTo(R, T.Y(y)); g.stroke(); }
  const vg = g.createRadialGradient(T.X(0), T.Y(5), 40, T.X(0), T.Y(5), COURT.half * T.s * 1.25);
  vg.addColorStop(0, 'rgba(255,255,255,.08)'); vg.addColorStop(1, 'rgba(0,0,0,.28)');
  g.fillStyle = vg; g.fillRect(L, Tp, R - L, B - Tp);
  // centre logo
  g.save(); g.globalAlpha = 0.09; g.fillStyle = '#fff'; g.font = F(800, Math.round(T.s * 0.9));
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.translate(T.X(0), T.Y(5)); g.rotate(-Math.PI / 2);
  g.fillText('HU-TU-TU', 0, 0); g.restore();
  arenaCache = { w, h, c };
  return c;
}

function led(g, w, y, hgt, text, flash, now, reduce) {
  const grd = g.createLinearGradient(0, y, 0, y + hgt);
  grd.addColorStop(0, '#0a0f1c'); grd.addColorStop(1, '#111a2e');
  g.fillStyle = grd; g.fillRect(0, y, w, hgt);
  g.save(); g.beginPath(); g.rect(0, y, w, hgt); g.clip();
  g.font = F(800, Math.round(hgt * 0.56)); g.textBaseline = 'middle';
  if (flash) {
    const on = reduce || Math.floor(now / 160) % 2 === 0;
    g.fillStyle = on ? flash.color : '#ffffff'; g.textAlign = 'center';
    g.fillText(flash.text, w / 2, y + hgt / 2 + 1);
  } else {
    const msg = text + '   ·   ';
    const tw = g.measureText(msg).width;
    const off = reduce ? 0 : -((now / 18) % tw);
    g.fillStyle = 'rgba(255,170,90,.9)'; g.textAlign = 'left';
    for (let x = off; x < w; x += tw) g.fillText(msg, x, y + hgt / 2 + 1);
  }
  // LED dot mask
  g.fillStyle = 'rgba(0,0,0,.28)';
  for (let x = 0; x < w; x += 4) g.fillRect(x, y, 1, hgt);
  g.restore();
}

export function drawCourt(g, w, h, raid, fx = {}) {
  const T = courtTransform(w, h);
  const now = fx.now ?? performance.now();
  const reduce = !!fx.reduceMotion;
  // screen shake right after an out or a tackle
  let sx = 0, sy = 0;
  if (!reduce && fx.shakeUntil && now < fx.shakeUntil) { const k = (fx.shakeUntil - now) / 350; sx = (Math.random() - 0.5) * 10 * k; sy = (Math.random() - 0.5) * 10 * k; }
  g.save(); g.translate(sx, sy);
  g.drawImage(arena(w, h, T), 0, 0);
  // the crowd twinkles
  if (!reduce) {
    g.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 18; i++) {
      const x = ((now * 0.07 + i * 977) % w), y = i % 2 ? (now * 0.03 + i * 37) % Math.max(1, T.Y(0) - 64) : h - ((now * 0.03 + i * 53) % Math.max(1, h - T.Y(COURT.width) - 64));
      g.fillRect(x, y, 2, 2);
    }
  }
  // LED boards
  const ledH = 30;
  led(g, w, T.Y(0) - 52, ledH, fx.ledText || 'HU-TU-TU   ·   KABADDI ON ONE REAL BREATH   ·   YOUR WEBCAM IS THE UMPIRE', fx.ledFlash, now, reduce);
  led(g, w, T.Y(COURT.width) + 22, ledH, 'THERE IS NO STAMINA BAR   ·   YOU ARE THE STAMINA BAR   ·   POWERED BY PRESAGE SMARTSPECTRA', fx.ledFlash, now + 700, reduce);

  // lines
  const Tp = T.Y(0.6), B = T.Y(COURT.width - 0.6);
  const vline = (x, color, width, dash = [], glow = 0) => {
    g.save(); g.setLineDash(dash); g.strokeStyle = color; g.lineWidth = width;
    if (glow) { g.shadowColor = color; g.shadowBlur = glow; }
    g.beginPath(); g.moveTo(T.X(x), Tp); g.lineTo(T.X(x), B); g.stroke(); g.restore();
  };
  g.strokeStyle = C.line; g.lineWidth = 3;
  g.strokeRect(T.X(-COURT.half), T.Y(0), COURT.half * 2 * T.s, COURT.width * T.s);
  vline(0, C.line, 5);
  vline(-COURT.baulk, C.line, 2); vline(-COURT.bonus, 'rgba(244,241,232,.6)', 2, [8, 6]);
  const baulkDone = raid?.crossedBaulk;
  vline(COURT.baulk, baulkDone ? C.green : C.line, baulkDone ? 4 : 2, [], baulkDone ? 14 : 0);
  const bonusLive = raid && raid.antis.filter((a) => a.in).length >= 6;
  vline(COURT.bonus, raid?.bonus ? C.touched : bonusLive ? 'rgba(255,210,63,.85)' : 'rgba(244,241,232,.6)', raid?.bonus ? 4 : 2, raid?.bonus ? [] : [8, 6], raid?.bonus ? 16 : bonusLive ? 6 : 0);
  g.fillStyle = C.muted; g.font = F(700, 12);
  g.fillText('BAULK', T.X(COURT.baulk) + 5, T.Y(1.0));
  g.fillText(bonusLive ? 'BONUS ●' : 'BONUS', T.X(COURT.bonus) + 5, T.Y(1.45));
  g.save(); g.translate(T.X(0) - 8, T.Y(COURT.width / 2)); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText('MID LINE', 0, 0); g.restore();
  g.font = F(800, 14); g.fillStyle = 'rgba(244,241,232,.6)';
  g.fillText('YOUR HALF', T.X(-COURT.half) + 12, T.Y(COURT.width) - 10);
  g.textAlign = 'right'; g.fillText('THE ANTIS', T.X(COURT.half) - 12, T.Y(COURT.width) - 10); g.textAlign = 'left';

  // do-or-die: the court border pulses red
  if (raid?.doOrDie) {
    const a = reduce ? 0.8 : 0.45 + 0.4 * Math.sin(now / 160);
    g.save(); g.strokeStyle = `rgba(255,59,59,${a})`; g.lineWidth = 8; g.shadowColor = '#ff3b3b'; g.shadowBlur = 24;
    g.strokeRect(T.X(-COURT.half) - 6, T.Y(0) - 6, COURT.half * 2 * T.s + 12, COURT.width * T.s + 12); g.restore();
  }

  if (!raid) { g.restore(); return T; }

  // raider trail
  for (let i = 0; i < raid.trail.length; i++) {
    const p = raid.trail[i], k = i / raid.trail.length;
    g.fillStyle = `rgba(255,122,26,${0.25 * k})`;
    g.beginPath(); g.arc(T.X(p.x), T.Y(p.y), 0.13 * T.s * (0.4 + k), 0, Math.PI * 2); g.fill();
  }
  // tag bursts
  for (const f of raid.flashes) {
    const age = raid.t - f.t; if (age > 650) continue;
    const q = age / 650, x = T.X(f.x), y = T.Y(f.y);
    g.strokeStyle = `rgba(255,210,63,${1 - q})`; g.lineWidth = 3;
    for (let k = 0; k < 10; k++) {
      const an = (k / 10) * Math.PI * 2, r0 = 0.45 * T.s + q * 0.6 * T.s, r1 = r0 + 0.3 * T.s;
      g.beginPath(); g.moveTo(x + Math.cos(an) * r0, y + Math.sin(an) * r0); g.lineTo(x + Math.cos(an) * r1, y + Math.sin(an) * r1); g.stroke();
    }
    g.fillStyle = `rgba(255,210,63,${1 - q})`; g.font = F(900, Math.round(T.s * 0.5)); g.textAlign = 'center';
    g.fillText('TOUCH', x, y - T.s * (0.9 + q * 0.6)); g.textAlign = 'left';
  }
  // players, drawn back to front (by feet position) so overlaps look right
  const rx = T.X(raid.raider.x), ry = T.Y(raid.raider.y), rr = 0.38 * T.s;
  if (fx.chanting && !reduce) {
    const ph = (now % 900) / 900;
    for (let k = 0; k < 3; k++) {
      const q = (ph + k / 3) % 1;
      g.strokeStyle = `rgba(255,122,26,${0.6 * (1 - q)})`; g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(rx, ry, (rr + q * rr * 3) * 1.2, (rr + q * rr * 3) * 0.45, 0, 0, Math.PI * 2); g.stroke();
    }
  }
  if (fx.review) { g.save(); g.strokeStyle = C.violet; g.setLineDash([6, 6]); g.lineWidth = 3; g.beginPath(); g.ellipse(rx, ry, rr * 2.2, rr * 0.8, 0, 0, Math.PI * 2); g.stroke(); g.restore(); }
  const people = raid.antis.filter((a) => a.in).map((a) => ({ a, y: a.y }));
  people.push({ raider: true, y: raid.raider.y });
  people.sort((p, q) => p.y - q.y);
  for (const p of people) {
    if (p.raider) {
      g.save(); g.shadowColor = C.raider; g.shadowBlur = 18;
      drawFigure(g, rx, ry, rr, raid.raider.fx, raid.raider.fy, { jersey: C.raider, trim: '#fff1e2', label: 'R', reach: 0.9, stride: raid.raider.stride || 0, crouch: 0.4 });
      g.restore();
      continue;
    }
    const a = p.a;
    const dx = raid.raider.x - a.x, dy = raid.raider.y - a.y, d = Math.hypot(dx, dy) || 1;
    drawFigure(g, T.X(a.x), T.Y(a.y), 0.34 * T.s, dx / d, dy / d, {
      jersey: C.anti, trim: a.holding ? C.hold : a.touched ? C.touched : a.chasing ? '#ff9f43' : C.antiRing,
      label: String(a.id + 1), reach: a.holding ? 1 : a.chasing ? 0.7 : 0.25, stride: a.stride || 0, crouch: a.chasing || a.holding ? 1 : 0.5,
    });
  }

  // big moments: OUT stamp, points pop, confetti
  if (fx.doneAt && raid.result) {
    const age = now - fx.doneAt;
    const res = raid.result;
    if (res.how === 'cant-lost' || res.how === 'time' || res.how === 'baulk' || res.how === 'do-or-die-empty') {
      const k = Math.min(1, age / 220);
      g.save(); g.translate(T.X(raid.raider.x), T.Y(raid.raider.y) - T.s * 1.2); g.rotate(-0.18);
      g.scale(1.6 - 0.6 * k, 1.6 - 0.6 * k); g.globalAlpha = k;
      g.fillStyle = C.hold; g.strokeStyle = '#fff'; g.lineWidth = 4;
      g.font = F(900, Math.round(T.s * 1.1)); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.strokeText('OUT', 0, 0); g.fillText('OUT', 0, 0); g.restore();
    } else if (res.you > 0 && age < 2200) {
      g.save(); g.globalAlpha = Math.max(0, 1 - age / 2200);
      g.fillStyle = C.green; g.font = F(900, Math.round(T.s * 1.2)); g.textAlign = 'center';
      g.fillText(`+${res.you}`, rx, ry - T.s * (1 + age / 900)); g.restore();
      if (!reduce) confetti(g, rx, ry, age, T.s, res.you >= 3 || res.allOut ? 140 : 60);
    }
  }
  g.restore();
  return T;
}

function confetti(g, x, y, age, s, n) {
  let seed = 99; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const t = age / 1000;
  for (let i = 0; i < n; i++) {
    const an = rnd() * Math.PI * 2, sp = (2 + rnd() * 5) * s;
    const px = x + Math.cos(an) * sp * t, py = y + Math.sin(an) * sp * t + 4 * s * t * t;
    g.fillStyle = ['#ff7a1a', '#ffd23f', '#3ddc84', '#7fd1ff', '#ff5ca8'][i % 5];
    g.globalAlpha = Math.max(0, 1 - t / 2.2);
    g.fillRect(px, py, 5, 3);
  }
  g.globalAlpha = 1;
}

// A kabaddi player, drawn upright (the classic 2.5D sports-game view) with
// feet at (x, y): striding legs, jersey with number, arms reaching toward
// the facing direction, head and hair. fx < 0 faces left.
export function drawFigure(g, x, y, r, fx, fy, { jersey, trim, label, reach = 0.3, stride = 0, crouch = 0 }) {
  const face = (fx || 1) >= 0 ? 1 : -1;
  const H = r * 3.1;                       // full height
  const hipY = y - H * (0.42 - crouch * 0.06);
  const shY = y - H * (0.74 - crouch * 0.1);
  const headY = y - H * (0.9 - crouch * 0.12);
  // shadow
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x, y, r * 0.95, r * 0.32, 0, 0, Math.PI * 2); g.fill();
  // legs
  const sw = Math.sin(stride * 3.2) * r * 0.55;
  g.strokeStyle = '#6b4632'; g.lineCap = 'round'; g.lineWidth = r * 0.3;
  g.beginPath(); g.moveTo(x - r * 0.18, hipY); g.lineTo(x - r * 0.18 + sw, y - r * 0.08); g.stroke();
  g.beginPath(); g.moveTo(x + r * 0.18, hipY); g.lineTo(x + r * 0.18 - sw, y - r * 0.08); g.stroke();
  // shorts
  g.fillStyle = '#10182a';
  g.beginPath(); g.roundRect(x - r * 0.42, hipY - r * 0.28, r * 0.84, r * 0.5, r * 0.12); g.fill();
  // back arm
  g.strokeStyle = '#7a503a'; g.lineWidth = r * 0.24;
  g.beginPath(); g.moveTo(x - face * r * 0.3, shY + r * 0.1);
  g.lineTo(x + face * r * (0.2 + reach * 0.7), shY + r * (0.55 - reach * 0.35)); g.stroke();
  // torso (jersey) with trim and number
  g.fillStyle = jersey; g.strokeStyle = trim; g.lineWidth = Math.max(1.5, r * 0.1);
  g.beginPath(); g.roundRect(x - r * 0.5, shY - r * 0.12, r * 1.0, hipY - shY, r * 0.3); g.fill(); g.stroke();
  g.fillStyle = trim; g.font = F(900, Math.max(9, Math.round(r * 0.62))); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, x, (shY + hipY) / 2); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  // front arm, reaching
  g.strokeStyle = '#8a5d43'; g.lineWidth = r * 0.26;
  g.beginPath(); g.moveTo(x + face * r * 0.32, shY + r * 0.08);
  g.quadraticCurveTo(x + face * r * (0.6 + reach * 0.4), shY + r * 0.3, x + face * r * (0.55 + reach * 0.95), shY + r * (0.45 - reach * 0.4)); g.stroke();
  // head and hair
  g.fillStyle = '#8a5d43'; g.beginPath(); g.arc(x + face * r * 0.05, headY, r * 0.4, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#16100c'; g.beginPath(); g.arc(x + face * r * 0.0, headY - r * 0.08, r * 0.4, Math.PI, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(x - face * r * 0.18, headY, r * 0.28, Math.PI * 0.5, Math.PI * 1.5, face < 0); g.fill();
}

export function raidClock(raid) {
  return Math.max(0, (RAID_MS - raid.t) / 1000);
}

export function drawEvidence(g, w, h, umpire, now, call) {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#111c45'; g.fillRect(0, 0, w, h);
  const pts = umpire.trace.filter(([t]) => t >= now - 6000);
  const top = 22, bot = h - 34;
  g.fillStyle = C.muted; g.font = '500 12px Hind, system-ui, sans-serif';
  g.fillText('Chest, from the camera', 10, 16);
  if (pts.length > 2) {
    let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
    const thr = umpire.inhaleThreshold;
    if (hi - lo < thr * 1.5) { const m = (hi + lo) / 2; lo = m - thr * 0.75; hi = m + thr * 0.75; }
    const X = (t) => 10 + ((t - (now - 6000)) / 6000) * (w - 20);
    const Y = (v) => bot - ((v - lo) / (hi - lo || 1)) * (bot - top);
    g.strokeStyle = '#7fd1ff'; g.lineWidth = 2; g.beginPath();
    pts.forEach(([t, v], i) => (i ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v))));
    g.stroke();
    for (const e of umpire.events) {
      if (e.t < now - 6000) continue;
      if (e.kind === 'chest-rise' || e.kind === 'flag' || e.kind === 'out') {
        g.fillStyle = e.kind === 'out' ? C.hold : e.kind === 'flag' ? C.touched : '#ffffff';
        g.fillRect(X(e.t) - 1, top, 2, bot - top);
      }
    }
  }
  // chant bar
  const r = call?.talkRatio ?? 0;
  g.fillStyle = C.muted; g.fillText('Chant', 10, h - 12);
  g.fillStyle = '#2b3b74'; g.fillRect(58, h - 22, w - 150, 12);
  g.fillStyle = call?.chanting ? '#3ddc84' : '#ff9f43'; g.fillRect(58, h - 22, (w - 150) * r, 12);
  // call light
  const st = call?.state || 'ok';
  const label = st === 'review' ? 'REVIEW' : st === 'out' ? 'OUT' : call?.chanting ? 'CANT ON' : 'QUIET';
  g.fillStyle = st === 'review' ? '#f2c14e' : st === 'out' ? C.hold : call?.chanting ? '#3ddc84' : '#ff9f43';
  g.beginPath(); g.arc(w - 74, h - 16, 7, 0, Math.PI * 2); g.fill();
  g.font = F(800, 12); g.fillText(label, w - 62, h - 12);
}
