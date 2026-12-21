// Tiny WebAudio sounds: a referee's whistle, a tag blip, a crowd roar.
// Output only. The app never opens the microphone.
let ctx = null;
const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());

export function whistle() {
  try {
    const a = ac(), t = a.currentTime;
    const o = a.createOscillator(), g = a.createGain(), lfo = a.createOscillator(), lg = a.createGain();
    o.type = 'sine'; o.frequency.value = 2900;
    lfo.frequency.value = 38; lg.gain.value = 180; lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.02);
    g.gain.setValueAtTime(0.18, t + 0.55); g.gain.linearRampToValueAtTime(0, t + 0.7);
    o.connect(g).connect(a.destination); o.start(t); lfo.start(t); o.stop(t + 0.72); lfo.stop(t + 0.72);
  } catch { /* audio is optional */ }
}

export function blip(f = 880) {
  try {
    const a = ac(), t = a.currentTime;
    const o = a.createOscillator(), g = a.createGain();
    o.frequency.value = f; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.2);
  } catch { /* optional */ }
}

export function roar(sec = 1.4) {
  try {
    const a = ac(), t = a.currentTime, n = Math.floor(a.sampleRate * sec);
    const buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n);
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.7; g.gain.value = 0.22;
    src.buffer = buf; src.connect(f).connect(g).connect(a.destination); src.start(t);
  } catch { /* optional */ }
}
