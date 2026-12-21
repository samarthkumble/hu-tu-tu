// Third-umpire replay. After every out, the evidence is replayed slowly,
// like a cricket DRS review: chest trace on top, chant underneath, a
// playhead, and a tick when each witness is confirmed.
import { FONT } from './render.js';
const F = (w, px) => `${Math.min(700, w)} ${Math.round(px * 1.3)}px ${FONT}`;
const B = (w, px) => `${w} ${px}px Hind, system-ui, sans-serif`;

export function replayEvidence(umpire) {
  const out = umpire.events.findLast((e) => e.kind === 'out');
  if (!out) return null;
  const t1 = out.t + 300, t0 = out.t - 3700;
  const trace = umpire.trace.filter(([t]) => t >= t0 && t <= t1);
  const chant = umpire.chantLog.filter(([t]) => t >= t0 && t <= t1);
  const rise = umpire.events.findLast((e) => e.kind === 'chest-rise' && e.t <= out.t && e.t >= t0);
  let stop = null;
  for (let i = 1; i < chant.length; i++) if (chant[i - 1][2] === 1 && chant[i][2] === 0) stop = chant[i][0];
  if (stop == null) stop = chant.find(([, , c]) => c === 0)?.[0] ?? null;
  return { t0, t1, outT: out.t, reason: out.reason, trace, chant, riseT: rise?.t ?? null, stopT: stop, mode: { chest: umpire.o.useChest, talk: umpire.o.useTalk } };
}

export function playReplay(canvas, ev, { speed = 0.75, onDone } = {}) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const dur = (ev.t1 - ev.t0) / speed;
  const start = performance.now();
  const X = (t) => 40 + ((t - ev.t0) / (ev.t1 - ev.t0)) * (W - 80);
  const vals = ev.trace.map((p) => p[1]);
  const lo = Math.min(...vals, 0), hi = Math.max(...vals, 1);
  const chestTop = 74, chestBot = H * 0.56;
  const Y = (v) => chestBot - ((v - lo) / (hi - lo || 1)) * (chestBot - chestTop);
  const chantTop = H * 0.64, chantBot = H * 0.8;
  let raf;

  function frame(now) {
    const k = Math.min(1, (now - start) / dur);
    const tp = ev.t0 + k * (ev.t1 - ev.t0);
    g.fillStyle = '#070c16'; g.fillRect(0, 0, W, H);
    // header strip, broadcast style
    g.fillStyle = '#5b2be0'; g.fillRect(0, 0, W, 46);
    g.fillStyle = '#fff'; g.font = F(600, 22); g.fillText('Third umpire: breath review', 20, 32);
    g.font = B(500, 13); g.textAlign = 'right'; g.fillText(`${(speed).toFixed(2)}× replay`, W - 20, 30); g.textAlign = 'left';
    // lanes
    g.fillStyle = '#9fb3cc'; g.font = B(600, 12);
    g.fillText(ev.mode.chest ? 'Chest, from the camera' : 'Chest witness off', 40, chestTop - 8);
    g.fillText(ev.mode.talk ? 'Chant, from the camera' : 'Chant witness off', 40, chantTop - 8);
    g.strokeStyle = '#1d2a42'; g.lineWidth = 1;
    g.strokeRect(40, chestTop, W - 80, chestBot - chestTop); g.strokeRect(40, chantTop, W - 80, chantBot - chantTop);
    // chest trace up to playhead
    g.strokeStyle = '#7fd1ff'; g.lineWidth = 3; g.beginPath();
    let first = true;
    for (const [t, v] of ev.trace) { if (t > tp) break; first ? g.moveTo(X(t), Y(v)) : g.lineTo(X(t), Y(v)); first = false; }
    g.stroke();
    // chant bars up to playhead
    for (const [t, r, c] of ev.chant) {
      if (t > tp) break;
      g.fillStyle = c ? '#3ddc84' : '#ff9f43';
      const hgt = (chantBot - chantTop) * Math.max(0.08, r);
      g.fillRect(X(t), chantBot - hgt, Math.max(2, (W - 80) / ev.chant.length), hgt);
    }
    // playhead
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(tp), chestTop - 4); g.lineTo(X(tp), chantBot + 4); g.stroke();
    // checks
    const checks = [];
    if (ev.reason === 'breath') {
      if (ev.riseT != null) checks.push([ev.riseT, 'Chest rose like a breath']);
      if (ev.stopT != null) checks.push([ev.stopT, 'Chant stopped']);
    } else {
      if (ev.stopT != null) checks.push([ev.stopT, 'Chant stopped']);
      checks.push([ev.outT, 'Silent for 0.9 s']);
    }
    checks.sort((a, b) => a[0] - b[0]);
    checks.forEach(([t, label], i) => {
      if (tp < t) return;
      g.strokeStyle = '#ffd23f'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(t), chestTop); g.lineTo(X(t), chantBot); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ffd23f'; g.font = F(600, 16);
      g.fillText(`✓ ${label}`, 40 + i * 260, H - 40);
    });
    if (k >= 1) {
      g.fillStyle = '#ff3b3b'; g.fillRect(W - 210, H - 70, 170, 48);
      g.fillStyle = '#fff'; g.font = F(700, 32); g.textAlign = 'center'; g.fillText('OUT', W - 125, H - 35); g.textAlign = 'left';
      onDone?.();
      return;
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
