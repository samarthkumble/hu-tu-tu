// DEMO-MODE stand-in for the SmartSpectra renderer SDK.
// It never measures anything. It makes SYNTHETIC signals from the keyboard
// so the game can be tried without a camera, an API key or credits:
//   hold C  = chant "kabaddi"     (talking on, chest slowly falls)
//   press B = breathe in          (chest rises, chant stops)
//   hold V  = bad camera signal   (validation "too much movement")
// Your lungs are simulated too: chant long enough and the demo runs out of
// breath on its own. Every screen in demo mode says "demo data".

export const ProcessingStatus = { kUninitialized: 0, kIdle: 1, kStarting: 2, kRunning: 3, kStopping: 4, kError: 5 };
export const ValidationCode = { kOk: 0 };
export function decodeMetrics(buf) { return buf; }

const keys = { c: false, v: false };
let gaspUntil = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'c') keys.c = true;
    if (k === 'v') keys.v = true;
    if (k === 'b') gaspUntil = performance.now() + 450;
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'c') keys.c = false;
    if (k === 'v') keys.v = false;
  });
  window.__hutuDemo = keys;
  window.__hutuDemoGasp = () => { gaspUntil = performance.now() + 450; };
}

export class SmartSpectraSDK {
  static version = 'demo';
  constructor() { this.h = {}; this.timers = []; }
  on(ev, cb) { (this.h[ev] ||= []).push(cb); return this; }
  emit(ev, ...a) { for (const cb of this.h[ev] || []) cb(...a); }
  useMediaStream() { return this; }

  stream() {
    const c = document.createElement('canvas');
    c.width = 320; c.height = 240;
    const g = c.getContext('2d');
    const draw = () => {
      g.fillStyle = '#26303b'; g.fillRect(0, 0, 320, 240);
      g.fillStyle = '#56657a';
      const lift = this.v * 1.2;
      g.beginPath(); g.ellipse(160, 236 - lift, 95, 62, 0, Math.PI, 0); g.fill();
      g.beginPath(); g.arc(160, 108 - lift * 0.4, 44, 0, Math.PI * 2); g.fill();
      // the preview is mirrored on screen, so write the labels mirrored
      g.save(); g.translate(320, 0); g.scale(-1, 1);
      g.fillStyle = '#f2c14e'; g.font = 'bold 13px system-ui'; g.fillText('DEMO: no camera', 10, 20);
      if (this.talking) { g.fillStyle = '#fff'; g.fillText('“kabaddi kabaddi…”', 98, 190); }
      g.restore();
    };
    this.timers.push(setInterval(draw, 66));
    draw();
    return c.captureStream(15);
  }

  async start() {
    this.emit('processingStatus', ProcessingStatus.kStarting);
    this.v = 0; this.phase = 0; this.talking = false;
    this.lung = 0; this.lungMax = 9000 + Math.random() * 5000;
    this.emit('streamAvailable', this.stream());
    await new Promise((r) => setTimeout(r, 300));
    this.emit('processingStatus', ProcessingStatus.kRunning);
    let last = performance.now();
    this.timers.push(setInterval(() => {
      const now = performance.now();
      const dt = now - last; last = now;
      const ts = Date.now() * 1000;
      const gasp = now < gaspUntil;
      let chanting = keys.c && !gasp;
      if (chanting) {
        this.lung += dt;
        if (this.lung > this.lungMax) { gaspUntil = now + 450; chanting = false; } // out of breath
      } else if (!gasp) this.lung = Math.max(0, this.lung - dt * 2);
      if (gasp) { this.v += 5.5 * dt / 450; this.lung = 0; this.lungMax = 9000 + Math.random() * 5000; }
      else if (chanting) this.v -= 3.6 * dt / 10000;
      else { this.phase += 2 * Math.PI * (14 / 60) * dt / 1000; this.v += (3 * Math.sin(this.phase) - this.v) * 0.05; }
      this.talking = chanting;
      const flick = Math.random() < (chanting ? 0.12 : 0.03);
      const talk = chanting ? !flick : flick;
      this.emit('validationStatus', keys.v ? 12 : 0, ts, '');
      if (keys.v) return;
      this.emit('metrics', {
        breathing: { upperTrace: [{ timestamp: ts, value: this.v + (Math.random() - 0.5) * 0.25 }] },
        face: { talking: [{ timestamp: ts, detected: talk }] },
      }, ts);
    }, 40));
  }

  async stop() { this.timers.forEach(clearInterval); this.timers = []; this.emit('processingStatus', ProcessingStatus.kIdle); }
  destroy() { this.timers.forEach(clearInterval); this.timers = []; }
}
