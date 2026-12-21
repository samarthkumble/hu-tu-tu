import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../scripts/balance.mjs';
import { PKL_RAIDS } from '../src/game.js';

// The antis are tuned against real Pro Kabaddi raid outcomes. This guards
// that tuning. Honest about the fit: the raider-out rate matches PKL within
// 5 points; amateurs at a laptop score more often than PKL pros (about 50%
// scoring raids vs 34%), and the test allows that, no more.
test('raider-out rate matches real Pro Kabaddi; scoring stays in range', () => {
  const d = simulate(3000, 42);
  const pct = (x) => (x * 100).toFixed(1) + '%';
  assert.ok(Math.abs(d.out - PKL_RAIDS.out) < 0.05, `out ${pct(d.out)} vs PKL ${pct(PKL_RAIDS.out)}`);
  assert.ok(Math.abs(d.successful - PKL_RAIDS.successful) < 0.2, `successful ${pct(d.successful)} vs PKL ${pct(PKL_RAIDS.successful)}`);
  assert.ok(Math.abs(d.empty - PKL_RAIDS.empty) < 0.2, `empty ${pct(d.empty)} vs PKL ${pct(PKL_RAIDS.empty)}`);
});
