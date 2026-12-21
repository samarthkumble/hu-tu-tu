import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Umpire } from '../src/umpire.js';
import { synth, run } from './signals.mjs';

const AMP = 6; // normal breath size in these streams

const firstOut = (calls) => calls.find((c) => c.state === 'out');

test('a clean 12 s chant is never called out', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = synth([{ kind: 'chant', ms: 12000 }], { seed });
    const u = new Umpire({ breathAmp: AMP });
    assert.equal(firstOut(run(u, s)), undefined, `seed ${seed}`);
  }
});

test('stopping to gasp loses the cant for breath, within a second', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = synth([{ kind: 'chant', ms: 6000 }, { kind: 'gasp', ms: 500 }, { kind: 'silent', ms: 2000 }], { seed });
    const gaspAt = s.marks[1].t;
    const out = firstOut(run(new Umpire({ breathAmp: AMP }), s));
    assert.ok(out, `seed ${seed}: no call`);
    assert.equal(out.reason, 'breath', `seed ${seed}`);
    assert.ok(out.t - gaspAt < 1300, `seed ${seed}: slow call ${out.t - gaspAt} ms`);
  }
});

test('going quiet without breathing in is out for silence', () => {
  const s = synth([{ kind: 'chant', ms: 5000 }, { kind: 'silent', ms: 3000 }], { seed: 3 });
  const out = firstOut(run(new Umpire({ breathAmp: AMP }), s));
  assert.equal(out?.reason, 'silence');
});

test('a chest rise while the chant carries on is flagged, never out', () => {
  // A wobble (e.g. leaning) that lifts the chest trace, but chanting goes on.
  const s = synth([{ kind: 'chant', ms: 4000 }, { kind: 'gasp', ms: 400 }, { kind: 'chant', ms: 4000 }], { seed: 5 });
  for (const x of s.talking) if (x[0] >= 4000 && x[0] < 4400) x[1] = 1; // still talking during the rise
  const u = new Umpire({ breathAmp: AMP });
  const calls = run(u, s);
  assert.equal(firstOut(calls), undefined);
  assert.ok(u.events.some((e) => e.kind === 'flag'));
});

test('bad camera signal pauses the raid and never gets you out', () => {
  // The camera loses you exactly while you gasp. The umpire must not guess.
  const s = synth(
    [{ kind: 'chant', ms: 4000 }, { kind: 'gasp', ms: 500 }, { kind: 'chant', ms: 4000 }],
    { seed: 9, badAt: [[3900, 5200]] },
  );
  const calls = run(new Umpire({ breathAmp: AMP }), s);
  assert.equal(firstOut(calls), undefined);
  assert.ok(calls.some((c) => c.state === 'review'));
  assert.equal(calls.at(-1).state, 'ok');
});

test('a data gap (no samples) is a review, not an out', () => {
  const s = synth([{ kind: 'chant', ms: 3000 }, { kind: 'chant', ms: 3000 }], { seed: 2 });
  s.trace = s.trace.filter(([t]) => t < 3000 || t > 4000);
  s.talking = s.talking.filter(([t]) => t < 3000 || t > 4000);
  const calls = run(new Umpire({ breathAmp: AMP }), s);
  assert.equal(firstOut(calls), undefined);
  assert.ok(calls.some((c) => c.state === 'review'));
});

test('chest-only mode (talking witness off) calls the inhale alone', () => {
  const s = synth([{ kind: 'chant', ms: 4000 }, { kind: 'gasp', ms: 500 }, { kind: 'chant', ms: 2000 }], { seed: 4 });
  const out = firstOut(run(new Umpire({ breathAmp: AMP, useTalk: false }), s));
  assert.equal(out?.reason, 'breath');
});

test('chanting is recognised despite a flickery talking flag', () => {
  const s = synth([{ kind: 'chant', ms: 3000 }], { seed: 11, flicker: 0.3 });
  const calls = run(new Umpire({ breathAmp: AMP }), s);
  assert.ok(calls.filter((c) => c.t > 1500).every((c) => c.chanting));
});
