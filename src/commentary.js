// Kabaddi commentary through the system's text-to-speech voice.
// Output only; it never listens. Can be muted from the header.
const LINES = {
  enter: ['And the raider is in!', 'Kabaddi, kabaddi, here we go!', 'Into the antis’ half!'],
  doOrDie: ['Do or die raid. Everything on this breath.'],
  touch: ['Touch! Now get back!', 'That’s a touch! Back to the midline!', 'Got one! Can the cant hold?'],
  bonus: ['Bonus line! That’s a bonus point!'],
  hold: ['They’ve got hold of the raider! Keep that chant going!', 'Held! It’s all about the breath now!'],
  home: ['Safe! Back over the midline!', 'Home safe! What a raid!'],
  empty: ['Back home, nothing taken. Empty raid.'],
  outBreath: ['A breath! Third umpire says… out!', 'The cant is broken. Out!'],
  outSilence: ['The chant has stopped! Out!'],
  allOut: ['All out! All seven gone!'],
  review: ['Third umpire is having a look.'],
};

let muted = false;
let lastAt = 0;
export function setMuted(m) { muted = m; if (m) try { speechSynthesis.cancel(); } catch { /* none */ } }
export function isMuted() { return muted; }

let onCaption = null;
// Every spoken line is also shown as a caption, even when the voice is muted.
export function setCaptionHandler(fn) { onCaption = fn; }

export function say(kind, { force = false } = {}) {
  const now = performance.now();
  if (!force && now - lastAt < 1400) return;
  const opts = LINES[kind]; if (!opts) return;
  lastAt = now;
  const line = opts[Math.floor(Math.random() * opts.length)];
  onCaption?.(line);
  if (muted || typeof speechSynthesis === 'undefined') return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(line);
    u.rate = 1.12; u.pitch = 1.05; u.volume = 0.9;
    const v = speechSynthesis.getVoices().find((x) => /en[-_]IN/i.test(x.lang)) || speechSynthesis.getVoices().find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch { /* speech is optional */ }
}
