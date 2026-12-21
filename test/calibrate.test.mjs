import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breathAmplitude, chantHeard, umpireConfig, turningPoints, recoveryBreathSeen, paceFor, cleanTrace } from '../src/calibrate.js';
import { synth } from './signals.mjs';

test('learns the breath size from three ordinary breaths', () => {
  const s = synth([{ kind: 'breathe', ms: 18000 }], { amp: 6, seed: 3 });
  const b = breathAmplitude(s.trace);
  assert.ok(b.ok, b.why);
  assert.ok(b.breaths >= 2);
  assert.ok(Math.abs(b.amp - 6) < 1.2, `amp ${b.amp}`);
});

test('a flat trace is not trusted', () => {
  const trace = Array.from({ length: 300 }, (_, i) => [i * 40, 0]);
  assert.equal(breathAmplitude(trace).ok, false);
});

test('turning points alternate', () => {
  const s = synth([{ kind: 'breathe', ms: 20000 }], { amp: 4, seed: 2 });
  const pts = turningPoints(s.trace, 1);
  for (let i = 1; i < pts.length; i++) assert.notEqual(pts[i].kind, pts[i - 1].kind);
});

test('chant check needs a sustained chant', () => {
  const s = synth([{ kind: 'chant', ms: 5000 }], { seed: 4 });
  assert.ok(chantHeard(s.talking, 0, 5000).ok);
  const q = synth([{ kind: 'silent', ms: 5000 }], { seed: 4 });
  assert.equal(chantHeard(q.talking, 0, 5000).ok, false);
});

test('a witness that fails calibration is switched off, not guessed', () => {
  assert.equal(umpireConfig({ breath: { ok: true, amp: 5 }, chant: { ok: true } }).mode, 'both');
  assert.equal(umpireConfig({ breath: { ok: false }, chant: { ok: true } }).mode, 'chant-only');
  assert.equal(umpireConfig({ breath: { ok: true, amp: 5 }, chant: { ok: false } }).mode, 'chest-only');
  assert.equal(umpireConfig({ breath: { ok: false }, chant: { ok: false } }).mode, 'none');
});

test('the recovery breath after a long chant confirms the chest witness', () => {
  const s = synth([{ kind: 'chant', ms: 8000 }, { kind: 'gasp', ms: 500 }, { kind: 'silent', ms: 3000 }], { seed: 6 });
  assert.ok(recoveryBreathSeen(s.trace, 8000, 6));
  const flat = synth([{ kind: 'chant', ms: 8000 }, { kind: 'silent', ms: 3500 }], { seed: 6 });
  assert.equal(recoveryBreathSeen(flat.trace, 8000, 6), false);
});

test('a chest witness that missed the recovery breath is switched off', () => {
  const c = umpireConfig({ breath: { ok: true, amp: 5 }, chant: { ok: true }, chestConfirmed: false, cantMs: 9000 });
  assert.equal(c.mode, 'chant-only');
});

test('court pace is fair to short and long breaths', () => {
  assert.equal(paceFor(null), 1);
  assert.equal(paceFor(5000), 1.5);    // short breath: quicker court
  assert.equal(paceFor(11000), 1);
  assert.equal(paceFor(30000), 0.8);   // long breath: slower, harder court
});

test('warm-up ignores the jump after someone shifts', () => {
  const tr = Array.from({ length: 500 }, (_, i) => [i * 40, i > 100 && i < 130 ? 40 : 0]);
  const val = [[0, 0], [4000, 12], [5200, 0]];
  const kept = cleanTrace(tr, val);
  assert.ok(kept.every(([t]) => t < 4000 || t >= 10200));
});
