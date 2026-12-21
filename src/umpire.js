// The breath umpire. Pure logic: no DOM, no SDK, fully unit-tested.
//
// Kabaddi's rule: a raider must chant "kabaddi" without a break, on one
// breath (the "cant"). Stopping the chant or taking a breath loses the cant.
//
// The umpire listens to two independent witnesses from SmartSpectra:
//   - TALKING  (face.talking)        : is the raider still chanting?
//   - CHEST    (breathing.upperTrace): did the chest rise (an inhale)?
//
// One rule runs the whole game:
//   A bad camera signal can pause a raid. It can never get you out.
//
// Calls it can make:
//   'ok'      cant is alive
//   'review'  the camera can't see well enough; the raid freezes, nobody is out
//   'out'     cant lost, with a reason: 'breath' (chest rose while the chant
//             stopped) or 'silence' (chant stopped for too long)
// A chest rise while the chant carries on is logged as a 'flag' and called
// nothing: you can't say "kabaddi" while breathing in, so one witness alone
// is not enough to give someone out.

export const DEFAULTS = {
  talkWindowMs: 800,        // sliding window for the flickery talking flag
  chantOn: 0.35,            // talking ratio to count as chanting
  chantOff: 0.15,           // below this, the chant has stopped
  silenceOutMs: 900,        // stopped chanting this long → cant lost
  inhaleRiseFrac: 0.4,      // chest rise ≥ this × your normal breath = inhale
  inhaleMinAbs: 0.5,        // never below this (trace units)
  inhaleSlopeMs: 450,       // the rise must happen within this window
  agreeMs: 700,             // inhale and silence must be this close in time
  badValidationMs: 300,     // validation ≠ OK this long → review
  gapMs: 450,               // no samples this long → review
  settleMs: 600,            // after a review, ignore evidence this long
  emaAlpha: 0.35,           // trace smoothing at ~25 Hz
  useChest: true,           // calibration can switch a witness off
  useTalk: true,
  artifactFrac: 4,          // a jump this many breaths big, this fast, is a glitch
  artifactMs: 300,
  rearmFrac: 0.3,           // count a breath once: re-arm after the chest falls back
};

// Validation codes that really break the evidence → review.
// On a real laptop webcam the SDK can report "frame rate too low" (11) or a
// framing hint for a whole session while the chest trace stays usable, so
// those only show a hint; they never stop the game.
export const HARD_CODES = new Set([1, 2, 7, 10, 12]);

export class Umpire {
  constructor(opts = {}) {
    this.o = { ...DEFAULTS, ...opts };
    this.breathAmp = opts.breathAmp ?? null; // from calibration
    this.reset(0);
  }

  get inhaleThreshold() {
    const a = this.breathAmp ?? 0;
    return Math.max(this.o.inhaleMinAbs, this.o.inhaleRiseFrac * a);
  }

  reset(t) {
    this.talk = [];            // [t, 0|1]
    this.trace = [];           // [t, smoothed]
    this.ema = null;
    this.trough = null;        // [t, value] lowest point since last reset
    this.lastTalkSample = t;
    this.lastTraceSample = t;
    this.badSince = null;
    this.lastValidationOk = true;
    this.settleUntil = t + this.o.settleMs;
    this.lastHeard = t;        // last time the chant ratio was above chantOff
    this.chanting = false;
    this.inhaleAt = null;      // last chest-rise evidence
    this.armed = true;
    this.peakSince = null;
    this.glitchUntil = 0;
    this.state = 'ok';
    this.reason = null;
    this.events = [];          // timeline for the raid card
    this.chantLog = [];        // [t, ratio, chanting] for the replay
    this.started = t;
  }

  log(t, kind, detail = {}) {
    this.events.push({ t, kind, ...detail });
  }

  feedValidation(t, code) {
    const ok = !HARD_CODES.has(code);
    if (!ok && this.badSince == null) this.badSince = t;
    if (ok) this.badSince = null;
    this.lastValidationOk = ok;
  }

  feedTalking(t, detected) {
    this.lastTalkSample = t;
    this.talk.push([t, detected ? 1 : 0]);
    const cut = t - this.o.talkWindowMs;
    while (this.talk.length && this.talk[0][0] < cut) this.talk.shift();
  }

  feedTrace(t, value) {
    this.lastTraceSample = t;
    this.ema = this.ema == null ? value : this.ema + this.o.emaAlpha * (value - this.ema);
    this.trace.push([t, this.ema]);
    const cut = t - 8000; // kept for the third-umpire replay
    while (this.trace.length && this.trace[0][0] < cut) this.trace.shift();

    if (t < this.settleUntil || this.state === 'review' || t < this.glitchUntil) {
      this.trough = [t, this.ema];
      return;
    }

    // A jump far bigger and faster than any breath is the camera, not you:
    // pause briefly and ignore it. (Real traces show these when someone shifts.)
    const amp = this.breathAmp ?? this.inhaleThreshold / this.o.inhaleRiseFrac;
    const fast = this.valueAt(t - this.o.artifactMs);
    if (fast != null && Math.abs(this.ema - fast) > this.o.artifactFrac * amp) {
      this.glitchUntil = t + 900;
      this.trough = [t, this.ema];
      this.log(t, 'glitch');
      return;
    }

    // Count each breath once: after an inhale, wait for the chest to fall back.
    if (!this.armed) {
      this.peakSince = Math.max(this.peakSince ?? this.ema, this.ema);
      if (this.ema <= this.peakSince - this.o.rearmFrac * amp) { this.armed = true; this.trough = [t, this.ema]; }
      return;
    }
    if (this.trough == null || this.ema < this.trough[1]) this.trough = [t, this.ema];

    // An inhale: the chest has climbed a full threshold above its lowest
    // point, and most of that climb happened in the last inhaleSlopeMs.
    const rise = this.ema - this.trough[1];
    const past = this.valueAt(t - this.o.inhaleSlopeMs);
    const recentRise = past == null ? 0 : this.ema - past;
    if (rise >= this.inhaleThreshold && recentRise >= 0.6 * this.inhaleThreshold) {
      this.inhaleAt = t;
      this.log(t, 'chest-rise', { rise: round(rise) });
      this.armed = false;
      this.peakSince = this.ema;
    }
  }

  valueAt(t) {
    let v = null;
    for (const [ts, x] of this.trace) { if (ts <= t) v = x; else break; }
    return v;
  }

  talkRatio() {
    if (!this.talk.length) return 0;
    let s = 0;
    for (const [, d] of this.talk) s += d;
    return s / this.talk.length;
  }

  // Advance the umpire's clock. Returns the current call.
  tick(t) {
    if (this.state === 'out') return this.call();

    // 1) Is the evidence good enough to judge at all?
    const badVal = (this.badSince != null && t - this.badSince >= this.o.badValidationMs) || t < this.glitchUntil;
    const gap = (this.o.useChest && t - this.lastTraceSample > this.o.gapMs)
             || (this.o.useTalk && t - this.lastTalkSample > this.o.gapMs);
    if (badVal || gap) {
      if (this.state !== 'review') this.log(t, 'review', { why: badVal ? 'camera' : 'no-signal' });
      this.state = 'review';
      return this.call();
    }
    if (this.state === 'review') {
      // Back to good: start fresh. Nothing seen during the review counts.
      this.state = 'ok';
      this.settleUntil = t + this.o.settleMs;
      this.lastHeard = t;
      this.inhaleAt = null;
      this.talk = [];
      this.log(t, 'resume');
      return this.call();
    }
    if (t < this.settleUntil) return this.call();

    // 2) Chant witness.
    const r = this.talkRatio();
    if (this.o.useTalk) {
      if (r >= this.o.chantOff) this.lastHeard = t;
      const wasChanting = this.chanting;
      this.chanting = this.chanting ? r >= this.o.chantOff : r >= this.o.chantOn;
      if (wasChanting !== this.chanting) this.log(t, this.chanting ? 'chant-on' : 'chant-off');
    } else {
      this.chanting = true;
      this.lastHeard = t;
    }
    const silentFor = t - this.lastHeard;
    this.chantLog.push([t, r, this.chanting ? 1 : 0]);
    while (this.chantLog.length && this.chantLog[0][0] < t - 8000) this.chantLog.shift();

    // 3) Both witnesses agree → out for breath.
    // The chest rose no earlier than agreeMs before the chant went quiet
    // (or while it was already quiet), and the quiet is real (≥150 ms).
    if (this.o.useChest && this.inhaleAt != null) {
      const agree = silentFor >= 150 && this.inhaleAt >= this.lastHeard - this.o.agreeMs;
      if (!this.o.useTalk || agree) return this.out(t, 'breath');
      if (silentFor < 150 && t - this.inhaleAt > this.o.agreeMs) {
        this.log(this.inhaleAt, 'flag', { note: 'chest rose but the chant carried on: no call' });
        this.inhaleAt = null;
      }
    }

    // 4) Chant stopped too long → out for silence.
    if (this.o.useTalk && silentFor >= this.o.silenceOutMs) return this.out(t, 'silence');

    return this.call();
  }

  out(t, reason) {
    this.state = 'out';
    this.reason = reason;
    this.log(t, 'out', { reason });
    return this.call();
  }

  call() {
    return { state: this.state, reason: this.reason, chanting: this.chanting, talkRatio: this.talkRatio() };
  }
}

function round(x) { return Math.round(x * 100) / 100; }
