import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, newRaid, step, COURT, autopilot, setRandom } from '../src/game.js';

const OK = { state: 'ok', chanting: true };
const QUIET = { state: 'ok', chanting: false };

function drive(raid, match, ms, input, call = OK) {
  for (let t = 0; t < ms && raid.phase !== 'done'; t += 33) step(raid, match, 33, input, call);
}

test('you cannot cross the midline until the umpire hears your cant', () => {
  const m = newMatch(); const r = newRaid(m);
  drive(r, m, 1000, { dx: 1, dy: 0 }, QUIET);
  assert.equal(r.phase, 'ready');
  assert.ok(r.raider.x < 0);
  drive(r, m, 600, { dx: 1, dy: 0 }, OK);
  assert.equal(r.phase, 'raiding');
});

test('touch an anti and get home with your cant: a point, and that anti is out', () => {
  setRandom(() => 0.99); // every tackle grip misses in this test
  const m = newMatch(); const r = newRaid(m);
  for (let t = 0; t < 25000 && r.phase !== 'done'; t += 33) step(r, m, 33, autopilot(r), OK);
  setRandom(Math.random);
  assert.ok(r.antis.some((a) => a.touched));
  assert.equal(r.result.how, 'home');
  assert.ok(r.result.you >= 1);
  assert.ok(m.onCourt.length < 7);
});

test('a tackle with a grip holds you until the cant runs out', () => {
  setRandom(() => 0); // every grip holds
  const m = newMatch(); const r = newRaid(m);
  r.phase = 'raiding'; r.raider.x = 4.6; r.raider.y = 4.2; r.tackleOn = true; // turned for home from deep
  for (let t = 0; t < 3000; t += 33) step(r, m, 33, { dx: -1, dy: 0 }, OK);
  setRandom(Math.random);
  assert.ok(r.antis.some((a) => a.holding), 'nobody got a hold');
  assert.ok(r.raider.x > 0, 'raider escaped');
  step(r, m, 33, { dx: -1, dy: 0 }, { state: 'out', reason: 'breath', chanting: false });
  assert.equal(r.result.how, 'cant-lost');
});

test('losing the cant in their half: you are out, antis score', () => {
  const m = newMatch(); const r = newRaid(m);
  drive(r, m, 800, { dx: 1, dy: 0 });
  step(r, m, 33, { dx: 0, dy: 0 }, { state: 'out', reason: 'breath', chanting: false });
  assert.equal(r.result.how, 'cant-lost');
  assert.equal(m.antis, 1);
});

test('a review freezes the raid clock and the antis', () => {
  const m = newMatch(); const r = newRaid(m);
  drive(r, m, 600, { dx: 1, dy: 0 });
  const t = r.t, ax = r.antis.map((a) => a.x);
  drive(r, m, 3000, { dx: 1, dy: 0 }, { state: 'review', chanting: false });
  assert.equal(r.t, t);
  assert.deepEqual(r.antis.map((a) => a.x), ax);
  assert.notEqual(r.phase, 'done');
});

test('coming back without touching anyone or crossing the baulk line is a failed raid', () => {
  const m = newMatch(); const r = newRaid(m);
  r.raider.y = 0.4;
  drive(r, m, 500, { dx: 1, dy: 0 });
  drive(r, m, 2000, { dx: -1, dy: 0 });
  assert.equal(r.result.how, 'baulk');
  assert.equal(m.antis, 1);
});

test('the raid clock is 30 seconds', () => {
  const m = newMatch(); const r = newRaid(m);
  r.raider.y = 0.3;
  drive(r, m, 300, { dx: 1, dy: 0 });
  drive(r, m, 31000, { dx: 0, dy: 0 });
  assert.equal(r.result.how, 'time');
  assert.ok(COURT.baulk > 0);
});
