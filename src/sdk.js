// Thin wrapper around the SmartSpectra renderer SDK.
// Hands the app plain callbacks on ONE clock (Date.now() milliseconds), so
// the umpire never has to think about SDK timestamps.
import { SmartSpectraSDK, ProcessingStatus } from '@smartspectra/node-sdk/renderer';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';

// Data minimisation: ask for exactly the two signals the umpire uses.
// 0 = chest breathing trace · 13 = talking. No pulse, no expressions.
export const REQUESTED = [0, 13];

export const HINTS = {
  0: 'Umpire can see you.',
  1: 'No face found. Sit in front of the camera.',
  2: 'Only the raider should be in view.',
  3: 'Move to the centre of the picture.',
  4: 'Move a little closer or further away.',
  5: 'Too dark. Turn on a light in front of you.',
  6: 'Too bright behind you. Move away from the window.',
  7: 'Your chest is not visible. Sit a bit further back.',
  10: 'Camera is adjusting…',
  11: 'Camera frame rate is too low. Add light or close other camera apps.',
  12: 'Too much movement. Steer with the keys, keep your body still.',
  13: 'Too close. Move back a little.',
  14: 'Too far. Move a little closer.',
  15: 'Too high in the picture.',
  16: 'Too low in the picture. Sit up.',
  17: 'Look straight at the screen.',
};

export const ERRORS = {
  2: 'The API key was rejected. Check PRESAGE_API_KEY in .env and run npm start again.',
  4: 'Your Presage credits are used up for now.',
  5: 'No internet. SmartSpectra needs the internet to authorise the key.',
  7: 'The camera is busy. Close other apps that use it and try again.',
};

const usToMs = (ts) => {
  if (ts == null) return null;
  if (typeof ts === 'number') return ts / 1000;
  if (typeof ts === 'bigint') return Number(ts) / 1000;
  if (typeof ts.toNumber === 'function') return ts.toNumber() / 1000;
  return Number(ts) / 1000;
};

export class Sensor {
  constructor({ apiKey, on = {} }) {
    this.apiKey = apiKey;
    this.on = on;
    this.sdk = null;
    this.offset = null;
    this.runningSince = null;
    this.cameraMs = 0;
  }

  // SDK clock → Date.now() clock, learned from the events themselves.
  clock(ms) {
    if (ms == null) return Date.now();
    const d = Date.now() - ms;
    if (this.offset == null || d < this.offset) this.offset = d;
    return ms + this.offset;
  }

  get running() { return !!this.sdk; }

  async start() {
    if (this.sdk) return;
    const sdk = new SmartSpectraSDK({
      apiKey: this.apiKey,
      requestedMetrics: REQUESTED,
      enableAccumulatedOutput: false,
      enableTelemetry: false,
    });
    this.sdk = sdk;
    sdk.on('processingStatus', (s) => {
      if (s === ProcessingStatus.kRunning && this.runningSince == null) this.runningSince = Date.now();
      if (s !== ProcessingStatus.kRunning && this.runningSince != null) {
        this.cameraMs += Date.now() - this.runningSince; this.runningSince = null;
      }
      this.on.status?.(s);
    });
    sdk.on('validationStatus', (code, ts) => this.on.validation?.(this.clock(usToMs(ts)), code));
    sdk.on('metrics', (buf) => {
      let m; try { m = decodeMetrics(buf); } catch { return; }
      for (const x of m.breathing?.upperTrace || []) this.on.trace?.(this.clock(usToMs(x.timestamp)), x.value);
      for (const x of m.face?.talking || []) this.on.talking?.(this.clock(usToMs(x.timestamp)), !!x.detected);
    });
    sdk.on('error', (code, message, retryable) => this.on.error?.({ code, message, retryable, hint: ERRORS[code] || null }));
    sdk.on('streamAvailable', (stream) => this.on.stream?.(stream));
    await sdk.start();
  }

  async stop() {
    const sdk = this.sdk;
    if (!sdk) return;
    this.sdk = null;
    try { await sdk.stop(); } catch { /* already stopped */ }
    try { sdk.destroy(); } catch { /* already gone */ }
    if (this.runningSince != null) { this.cameraMs += Date.now() - this.runningSince; this.runningSince = null; }
    this.on.stopped?.();
  }
}
