// Hu-Tu-Tu: a kabaddi raid on one real breath. The webcam is the umpire.
import { Sensor, HINTS } from './sdk.js';
import { Umpire } from './umpire.js';
import { breathAmplitude, chantHeard, umpireConfig, recoveryBreathSeen } from './calibrate.js';
import { newMatch, newRaid, step, matchOver, autopilot } from './game.js';
import { replayEvidence, playReplay } from './replay.js';
import { say, setMuted, isMuted, setCaptionHandler } from './commentary.js';
import { drawCourt, drawEvidence, raidClock, FONT } from './render.js';
import { whistle, blip, roar } from './audio.js';

/* global __PRESAGE_KEY__, __DEMO__ */
const DEMO = __DEMO__;
const $ = (id) => document.getElementById(id);
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sec = (ms) => (ms / 1000).toFixed(1);

const store = {
  get(k, d) { try { const v = localStorage.getItem('hutu.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('hutu.' + k, JSON.stringify(v)); } catch { /* storage is optional */ } },
};

const S = {
  screen: 'home',
  mode: 'solo',          // solo | hotseat | test
  players: [],           // {name, cfg, match, bestCantMs}
  turn: 0,
  sensor: null,
  stream: null,
  validation: { code: null, okSince: null },
  pulse: null,
  cal: null,             // calibration buffers
  umpire: null,
  raid: null,
  call: { state: 'ok', chanting: false, talkRatio: 0 },
  keys: {},
  reviewSince: null,
  test: null,
  controls: store.get('controls', 'keys'), // keys | switch
  switchPressed: false,
  said: {},
  // Start the camera at 640x480: on slower laptops the SDK's 1280x720 default
  // ends the session for low frame rate after a minute or two (seen in real logs).
  lite: !DEMO,
};
setMuted(store.get('muted', false));
let capTimer = null;
function caption(text) {
  const el = $('caption'); if (!el) return;
  el.textContent = text; el.hidden = false;
  clearTimeout(capTimer); capTimer = setTimeout(() => { el.hidden = true; }, 2600);
}
setCaptionHandler(caption);

/* ---------------- sensor ---------------- */

function ensureSensor() {
  if (S.sensor) return S.sensor;
  S.sensor = new Sensor({
    apiKey: __PRESAGE_KEY__,
    on: {
      stream: (st) => { S.stream = st; for (const v of document.querySelectorAll('video.cam')) v.srcObject = st; },
      validation: (t, code) => {
        // 11 = "frame rate low" is a warning, not a verdict: the trace stays usable,
        // so it must not block framing (it can last a whole session on some laptops).
        if (code === 0 || code === 11) { if (S.validation.okSince == null) S.validation.okSince = t; } else S.validation.okSince = null;
        if (S.validation.code !== code) { S.validation.code = code; const el = $('hint'); if (el) el.textContent = HINTS[code] || `Camera status ${code}`; }
        S.cal?.validation.push([t, code]);
        S.umpire?.feedValidation(t, code);
      },
      trace: (t, v) => { S.cal?.trace.push([t, v]); S.umpire?.feedTrace(t, v); },
      talking: (t, d) => { S.cal?.talking.push([t, d ? 1 : 0]); S.umpire?.feedTalking(t, d); },
      error: (e) => {
        if (e.code === 14 || e.retryable === false) {
          // The SDK session has ended. Stop sending frames and offer a fresh start.
          S.lite = true; S.ended = true;
          S.sensor?.stop();
          showError(e.hint || `${e.message} (code ${e.code})`, 'Restart camera', restartCamera);
        } else showError(e.hint || `${e.message} (code ${e.code})`);
      },
      stopped: () => { S.stream = null; },
    },
  });
  return S.sensor;
}

async function cameraOn() {
  const s = ensureSensor();
  if (!s.running) {
    try { await s.start({ lite: !!S.lite }); } catch (e) { showError(`Could not start the camera: ${e.message || e}`); throw e; }
  }
  document.body.classList.add('camera-on');
}
async function cameraOff() {
  if (S.sensor?.running) await S.sensor.stop();
  document.body.classList.remove('camera-on');
}
function showError(msg, action, onAction) {
  const el = $('err'); if (!el) return;
  el.textContent = msg; el.hidden = false;
  if (action) {
    const b = document.createElement('button'); b.textContent = action;
    b.onclick = () => { el.hidden = true; onAction(); };
    el.append(' ', b);
  }
}
async function restartCamera() {
  S.ended = false; $('err').hidden = true;
  await cameraOff();
  S.validation = { code: null, okSince: null };
  try { await cameraOn(); } catch { /* shown already */ }
}

/* ---------------- screens ---------------- */

function render(html) {
  $('app').innerHTML = html;
  for (const v of document.querySelectorAll('video.cam')) if (S.stream) v.srcObject = S.stream;
}

function header(extra = '') {
  return `<header><div class="brand"><b>Hu-Tu-Tu</b><span>kabaddi on one real breath</span></div>
    ${DEMO ? '<span class="demo">Demo mode: no camera</span>' : ''}
    <span class="spacer"></span>${extra}<button class="ghost rec" id="rec">${REC.on ? 'Stop recording' : 'Record demo'}</button><button class="ghost" id="mute">${isMuted() ? 'Commentary off' : 'Commentary on'}</button><span class="cam-badge">${DEMO ? 'Demo signals on' : 'Camera on'}</span>
    <button class="ghost" id="stopcam" title="Stops the camera now">Stop camera</button></header>
    <div class="err" id="err" hidden></div>`;
}
// Demo mode only: on-screen controls, so the demo is playable with a mouse
// or a phone (hold to chant, tap to breathe in, hold for a bad signal).
function demoPad() {
  if (!DEMO || document.getElementById('demopad')) return;
  const pad = document.createElement('div');
  pad.id = 'demopad'; pad.className = 'demopad';
  pad.innerHTML = '<span>Demo signals</span><button id="dp-c">Hold to chant (C)</button><button id="dp-b">Breathe in (B)</button><button id="dp-v">Hold: bad signal (V)</button>';
  document.body.appendChild(pad);
  const hold = (id, key) => {
    const el = $(id);
    const on = (e) => { e.preventDefault(); window.__hutuDemo[key] = true; el.classList.add('on'); };
    const off = () => { window.__hutuDemo[key] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
  };
  hold('dp-c', 'c'); hold('dp-v', 'v');
  $('dp-b').addEventListener('pointerdown', (e) => { e.preventDefault(); window.__hutuDemo.c = false; $('dp-c').classList.remove('on'); window.__hutuDemoGasp(); });
}

// ---- Record demo: records this window (and its sound on Windows) to a
// video file you can upload. Only while you press Record; the file is
// saved on your computer and goes nowhere else.
const REC = { on: false, rec: null, chunks: [], t0: 0, timer: null };
async function recordToggle() {
  if (REC.on) { REC.rec.stop(); return; }
  const hide = confirm('Record a demo video of this window.\n\nOK = hide my face in the recording (the app still sees you; the saved video shows a blurred camera).\nCancel = show my face.');
  let stream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true }); }
  catch (e) { showError(`Couldn't start recording (${e.message || e}). On Windows you can also press Win+Alt+R (Xbox Game Bar).`); return; }
  const type = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  REC.rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  REC.chunks = [];
  REC.rec.ondataavailable = (e) => { if (e.data.size) REC.chunks.push(e.data); };
  REC.rec.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(REC.chunks, { type: 'video/webm' }));
    a.download = `hu-tu-tu-demo-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.webm`;
    a.click();
    REC.on = false; clearInterval(REC.timer);
    document.body.classList.remove('recording', 'hideface');
    const b = $('rec'); if (b) b.textContent = 'Record demo';
    caption('Recording saved to your Downloads folder.');
  };
  stream.getVideoTracks()[0].addEventListener('ended', () => REC.on && REC.rec.stop());
  REC.rec.start(1000);
  REC.on = true; REC.t0 = Date.now();
  document.body.classList.add('recording'); if (hide) document.body.classList.add('hideface');
  const tick = () => { const b = $('rec'); if (b) b.textContent = `Stop recording ${Math.floor((Date.now() - REC.t0) / 60000)}:${String(Math.floor((Date.now() - REC.t0) / 1000) % 60).padStart(2, '0')}`; };
  tick(); REC.timer = setInterval(tick, 500);
}

function wireHeader() {
  demoPad();
  $('rec')?.addEventListener('click', (e) => { e.target.blur(); recordToggle(); });
  $('stopcam')?.addEventListener('click', async () => { await cameraOff(); home(); });
  $('mute')?.addEventListener('click', (e) => { setMuted(!isMuted()); store.set('muted', isMuted()); e.target.textContent = isMuted() ? 'Commentary off' : 'Commentary on'; e.target.blur(); });
}

function home() {
  S.screen = 'home'; S.umpire = null; S.raid = null; S.cal = null;
  const best = store.get('bestCantMs', 0);
  render(`${header()}
  <main class="home">
    <canvas id="attract" width="1120" height="820" aria-hidden="true"></canvas>
    <section class="hero">
      <p class="chant" aria-hidden="true">kabaddi kabaddi kabaddi kabaddi kab</p>
      <p class="chant-gloss">The cant: one word, chanted out loud on one breath.</p>
      <h1>Did she take a breath?</h1>
      <p class="lede">A kabaddi raid lasts one breath, and you prove it by chanting without a break.
      Your webcam is the umpire: it reads the chant from your face and watches your chest rise.
      There is no stamina bar. <b>You are the stamina bar.</b></p>
      <nav class="menu" aria-label="Play">
        <button class="primary" id="solo"><span class="t">Play a match</span><small>7 raids against the antis</small></button>
        <button id="hot"><span class="t">Pass the laptop</span><small>2 players, one camera</small></button>
        <button id="test"><span class="t">Umpire test</span><small>12 short trials</small></button>
        <button id="how"><span class="t">How the umpire decides</span><small>The rules, in a minute</small></button>
      </nav>
      <p class="ctl-label" id="ctl-label">Controls</p>
      <div class="controls" role="radiogroup" aria-labelledby="ctl-label">
        <label class="opt"><input type="radio" name="ctl" value="keys" ${S.controls === 'keys' ? 'checked' : ''}><b>Arrow keys</b><small>You steer the raider. Your breath is the clock.</small></label>
        <label class="opt"><input type="radio" name="ctl" value="switch" ${S.controls === 'switch' ? 'checked' : ''}><b>One switch, hands-free</b><small>The raider runs itself. Turn for home with any key, a click or an accessibility switch.</small></label>
      </div>
      ${best ? `<p class="best">Your longest cant on this laptop: <b>${sec(best)} s</b></p>` : ''}
    </section>
  </main>`);
  wireHeader();
  for (const r of document.querySelectorAll('input[name=ctl]')) r.onchange = () => { S.controls = r.value; store.set('controls', r.value); };
  $('solo').onclick = () => { S.mode = 'solo'; S.players = [player('You')]; S.turn = 0; consent(); };
  $('hot').onclick = () => { S.mode = 'hotseat'; S.players = [player('Raider 1'), player('Raider 2')]; S.turn = 0; consent(); };
  $('test').onclick = () => { S.mode = 'test'; S.players = [player('You')]; S.turn = 0; consent(); };
  $('how').onclick = how;
  attract();
}

// Attract mode, like an arcade cabinet: an AI raider plays on the home
// screen. Pure animation: no camera, no signals.
function attract() {
  const c = $('attract'); if (!c) return;
  const g = c.getContext('2d');
  let m = newMatch(), raid = newRaid(m), last = performance.now(), doneAt = null;
  raid.raider.y = 2 + Math.random() * 6;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const frame = (ts) => {
    if (S.screen !== 'home' || !document.body.contains(c)) return;
    const dt = Math.min(50, ts - last); last = ts;
    if (raid.phase !== 'done') {
      const out = raid.t > 9000 && Math.random() < 0.002;
      step(raid, m, dt, autopilot(raid, { turnHome: raid.t > 5200 }), out ? { state: 'out', reason: 'breath', chanting: false } : { state: 'ok', chanting: true }, 1);
      if (raid.phase === 'done') doneAt = performance.now();
    } else if (performance.now() - doneAt > 2200) {
      if (m.raidNo >= 5) m = newMatch();
      raid = newRaid(m); raid.raider.y = 2 + Math.random() * 6; doneAt = null;
    }
    if (ts - (c._drawn || 0) >= 32) { c._drawn = ts; drawCourt(g, c.width, c.height, raid, { now: performance.now(), chanting: raid.phase !== 'done', doneAt, reduceMotion: reduce }); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function freshMatch() { const m = newMatch({ raids: 7 }); m.reviewsLeft = 2; m.calls = []; return m; }
function player(name) { return { name, cfg: null, match: freshMatch(), bestCantMs: 0, consented: false }; }

// The umpire's record on this laptop: every out it called, and every time a
// player challenged it after watching the replay. Collected during normal
// play, so the umpire is checked every time someone plays.
function umpireRecord() { return store.get('umpireRecord', { outs: 0, challenged: 0, overturned: 0 }); }
function saveRecord(r) { store.set('umpireRecord', r); }
const P = () => S.players[S.turn];

function how() {
  render(`${header()}<main class="page"><h1>How the umpire decides</h1>
  <p>Two witnesses come from the Presage SmartSpectra SDK, 25 times a second:</p>
  <ul>
    <li><b>The chant.</b> SmartSpectra's <i>talking</i> signal. It flickers, so the umpire looks at the last 0.8 s, not one frame.</li>
    <li><b>The chest.</b> SmartSpectra's chest-movement trace rises when you breathe in. Before your first raid, the umpire learns how big your normal breath looks.</li>
  </ul>
  <p><b>Out for breath:</b> your chest rose by a good part of a breath <i>and</i> the chant stopped at the same moment. You can't say "kabaddi" while breathing in, so both witnesses have to agree.</p>
  <p><b>Out for silence:</b> the chant stopped for 0.9 s.</p>
  <p><b>No call:</b> the chest rose but the chant carried on. One witness isn't enough. It shows on your raid card as a yellow mark.</p>
  <p><b>Third-umpire review:</b> if the camera loses you (bad light, two faces, too much movement, no data), the raid freezes. <b>A bad signal can pause a raid. It can never get you out.</b> After 4 s of review the raid is replayed.</p>
  <p>If a witness can't see you clearly during the warm-up, the umpire switches it off instead of guessing, and tells you.</p>
  <p><b>Challenge the umpire.</b> After an out, the third-umpire replay shows the evidence. You get two reviews a match: if you're sure you didn't breathe, overturn the call. Every out and every challenge goes into the umpire's record on this laptop: ${(() => { const R = umpireRecord(); return `<b>${R.outs}</b> outs called, <b>${R.challenged}</b> challenged, <b>${R.overturned}</b> overturned so far`; })()}.</p>
  <button id="back">Back</button></main>`);
  wireHeader(); $('back').onclick = home;
}

function consent() {
  const p = P();
  if (p.consented) return toss();
  render(`${header()}<main class="page narrow">
  <h1>${S.mode === 'hotseat' ? h(p.name) + ': before you raid' : 'Before you raid'}</h1>
  ${S.mode === 'hotseat' ? `<label class="field">Name on the scoreboard <input id="nm" maxlength="16" value="${h(p.name)}"></label>` : ''}
  <p>Hu-Tu-Tu is a game. It uses your camera to watch for two things: whether you're still chanting, and whether your chest rises as you breathe in.</p>
  <div class="checks">
    <label><input type="checkbox"> I am 18 or older.</label>
    <label><input type="checkbox"> This is a game, not a health check. Nothing here says anything about my health.</label>
    <label><input type="checkbox"> The camera runs only during the warm-up, raids and the umpire test, and I can stop it at any time with "Stop camera".</label>
    <label><input type="checkbox"> Video stays on this laptop. Only my scores and longest cant are saved here. No video, no pictures, no measurements are kept.</label>
    <label><input type="checkbox"> Only I am in the camera's view while I play.</label>
  </div>
  <p class="small muted">Hu-Tu-Tu asks SmartSpectra for <b>two signals only</b>: how your chest moves and whether you're talking. It doesn't even request your pulse. SmartSpectra processes the video on this laptop and contacts Presage only to check the app's API key; optional SDK telemetry is switched off. The microphone is never used: the "chant" is read from your face, not your voice.</p>
  <div class="row"><button id="back" class="ghost">Back</button><span class="spacer"></span><button class="primary" id="go" disabled>Start the camera</button></div>
  </main>`);
  wireHeader();
  const boxes = [...document.querySelectorAll('.checks input')];
  const upd = () => { $('go').disabled = !boxes.every((b) => b.checked); };
  boxes.forEach((b) => (b.onchange = upd));
  $('back').onclick = home;
  $('go').onclick = async () => {
    if ($('nm')) p.name = $('nm').value.trim() || p.name;
    p.consented = true;
    try { await cameraOn(); } catch { return; }
    toss();
  };
}

/* ---------------- warm-up / calibration ("the toss") ---------------- */

function toss() {
  const p = P();
  if (p.cfg) return S.mode === 'test' ? umpireTest() : raidScreen();
  S.screen = 'toss';
  S.umpire = null;
  render(`${header()}<main class="toss">
    <div class="camwrap"><video class="cam" autoplay muted playsinline></video><div class="hint" id="hint">${h(HINTS[S.validation.code] || 'Starting camera…')}</div></div>
    <div class="steps">
      <h1>Warm-up${S.mode === 'hotseat' ? ': ' + h(p.name) : ''}</h1>
      <p class="muted">Under a minute: the umpire learns your breath, then you take the one-breath challenge.</p>
      <ol id="steps">
        <li id="s1">Sit so your face <b>and</b> chest are in the picture, with a light in front of you.</li>
        <li id="s2">Breathe normally for 18 seconds.</li>
        <li id="s3"><b>One-breath challenge:</b> chant <b>kabaddi-kabaddi-kabaddi…</b> on one breath for as long as is <i>comfortable</i>, then breathe.</li>
      </ol>
      <div class="big" id="cue">Getting the camera ready…</div>
      <div class="meter"><div id="bar"></div></div>
    </div></main>`);
  wireHeader();
  runToss().catch((e) => showError(String(e)));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond, onTick, timeoutMs = 60000) {
  const t0 = Date.now();
  while (!cond()) { if (S.screen !== 'toss' && S.screen !== 'test') throw new Error('left'); onTick?.(); if (Date.now() - t0 > timeoutMs) return false; await sleep(100); }
  return true;
}
async function timed(ms, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (S.screen !== 'toss') throw new Error('left');
    const left = Math.ceil((ms - (Date.now() - t0)) / 1000);
    $('cue').textContent = `${label} ${left}`;
    $('bar').style.width = `${((Date.now() - t0) / ms) * 100}%`;
    await sleep(100);
  }
}

async function runToss() {
  const p = P();
  const mark = (id, cls) => $(id)?.classList.add(cls);
  // 1) framing
  mark('s1', 'now');
  $('cue').textContent = 'Find your spot…';
  const framed = await waitFor(() => S.validation.okSince != null && Date.now() - S.validation.okSince > 1500, null, 45000);
  if (!framed) { $('cue').textContent = 'The umpire still can’t see you clearly. Follow the hint under the picture.'; await waitFor(() => S.validation.okSince != null && Date.now() - S.validation.okSince > 1500); }
  mark('s1', 'done'); mark('s2', 'now');
  // 2) normal breathing
  S.cal = { trace: [], talking: [], validation: [] };
  await timed(18000, 'Breathe normally…');
  const breath = breathAmplitude(S.cal.trace, { validation: S.cal.validation });
  mark('s2', 'done'); mark('s3', 'now');
  // 3) one-breath challenge: answers the NCERT question ("how long can you
  //    say kabaddi on one breath?"), and checks both witnesses live on THIS
  //    camera at the moment the cant ends. No separate test session needed.
  $('cue').textContent = 'Take a comfortable breath… then chant!';
  const u = new Umpire({ breathAmp: breath.ok ? breath.amp : null, useChest: breath.ok, useTalk: true });
  u.reset(Date.now()); S.umpire = u;
  S.cal.talking = [];
  let call = u.tick(Date.now());
  const heardStart = await waitFor(() => { call = u.tick(Date.now()); if (call.state === 'out') { u.reset(Date.now()); } return call.chanting; }, null, 15000);
  let cantMs = null, tEnd = Date.now(), endReason = null;
  if (heardStart) {
    const c0 = Date.now() - 400; // the umpire needs ~0.4 s to be sure you're chanting
    while (true) {
      if (S.screen !== 'toss') throw new Error('left');
      call = u.tick(Date.now());
      const el = Date.now() - c0;
      $('cue').textContent = `Kabaddi-kabaddi… ${sec(el)} s`;
      $('bar').style.width = `${Math.min(100, (el / 25000) * 100)}%`;
      if (call.state === 'out') { endReason = call.reason; break; }
      if (el >= 25000) { endReason = 'cap'; break; }
      await sleep(50);
    }
    tEnd = Date.now(); cantMs = tEnd - c0;
    $('cue').textContent = endReason === 'cap' ? 'Brilliant. Stop and breathe!' : 'Breathe!';
    await sleep(3200);
  }
  S.umpire = null;
  const chant = heardStart ? chantHeard(S.cal.talking, tEnd - cantMs + 400, tEnd - 300) : { ok: false, ratio: 0 };
  const chestConfirmed = breath.ok ? (endReason === 'breath' || recoveryBreathSeen(S.cal.trace, tEnd, breath.amp)) : false;
  mark('s3', 'done');
  S.cal = null;
  const cfg = umpireConfig({ breath, chant, chestConfirmed, cantMs });
  if (cantMs) store.set('bestOneBreathMs', Math.max(store.get('bestOneBreathMs', 0), cantMs));
  const words = {
    both: 'Both witnesses are on: the umpire will judge your chant and your breath.',
    'chant-only': 'The umpire will judge on your chant alone (stop chanting = out), because it couldn’t reliably see your breathing on this camera. A lamp in front of you and sitting a little further back usually fixes this: try “Warm up again”.',
    'chest-only': 'The umpire will judge on your chest alone, because it didn’t hear a clear chant. Face the camera and chant clearly, then warm up again.',
    none: 'The umpire couldn’t see your breath or your chant clearly. Add light in front of you, sit so your chest is in view, and try again.',
  };
  const tick = (ok) => (ok ? '<b class="ok">✓</b>' : '<b class="no">✗</b>');
  render(`${header()}<main class="page narrow"><h1>${cfg.mode === 'both' ? 'Umpire ready' : 'Umpire check'}</h1>
    ${cantMs ? `<div class="onebreath"><small>One-breath challenge</small><b>${sec(cantMs)}<em>s</em></b><span>of <i>kabaddi-kabaddi</i> on one breath${endReason === 'cap' ? ' (and you could have gone on)' : ''}</span></div>` : ''}
    <ul class="checklist">
      <li>${tick(chant.ok)} The umpire ${chant.ok ? 'heard' : 'didn’t clearly hear'} your chant (${Math.round(chant.ratio * 100)}% of the time)</li>
      <li>${tick(breath.ok)} It ${breath.ok ? `learned your normal breath (${breath.breaths} breaths)` : 'couldn’t see your normal breathing clearly'}</li>
      <li>${tick(chestConfirmed)} It ${chestConfirmed ? 'saw the breath you took when the chant ended' : 'didn’t see the breath you took when the chant ended'}</li>
    </ul>
    <p>${words[cfg.mode]}</p>
    ${cfg.cantMs ? `<p class="small muted">Court pace tuned to your breath: <b>×${cfg.pace.toFixed(2)}</b>. A raid has to fit in one breath, so a shorter breath gets a quicker court and a longer one a slower, harder court. Fair for every pair of lungs.</p>` : ''}
    <p class="small muted">Chant only as long as is comfortable. Don’t push to empty, and stop if you feel light-headed.</p>
    <div class="row"><button class="ghost" id="again">Warm up again</button><span class="spacer"></span>
    ${cfg.mode !== 'none' ? `<button class="primary" id="go">${S.mode === 'test' ? 'Start the umpire test' : 'To the mat'}</button>` : ''}</div></main>`);
  wireHeader();
  $('again').onclick = () => toss();
  if ($('go')) $('go').onclick = () => { p.cfg = cfg; S.mode === 'test' ? umpireTest() : raidScreen(); };
}

/* ---------------- raids ---------------- */

function newUmpire(now) {
  const cfg = P().cfg;
  const u = new Umpire({ breathAmp: cfg.breathAmp, useChest: cfg.useChest, useTalk: cfg.useTalk });
  u.reset(now);
  return u;
}

function scoreboard() {
  if (S.mode === 'hotseat') {
    return `<div class="bug">${S.players.map((p, i) => `<span class="nm ${i === S.turn ? 'on' : ''}">${h(p.name)}</span><b>${p.match.you}</b>`).join('<span class="gap"></span>')}</div>`;
  }
  const m = P().match;
  return `<div class="bug"><span class="nm on">You</span><b>${m.you}</b><b class="them">${m.antis}</b><span class="nm">Antis</span></div>`;
}

function raidScreen() {
  S.screen = 'raid';
  // The SDK ended the last session (camera too slow). Pressing "Next raid" is the
  // player's own action, so it is the fresh start the SDK docs ask for.
  if (S.ended) restartCamera();
  const p = P();
  S.raid = newRaid(p.match);
  S.umpire = newUmpire(Date.now());
  S.reviewSince = null;
  S.cantStart = null;
  S.switchPressed = false;
  S.cantEnd = null;
  S.doneAt = null; S.shakeUntil = 0; S.led = null;
  S.said = {};
  render(`${header(`<div class="board" id="board">${scoreboard()}</div>`)}
  <main class="arena">
    <div class="courtwrap"><canvas id="court" width="1120" height="820"></canvas>
      <div class="banner" id="banner"></div>
      <div class="caption" id="caption" role="status" aria-live="polite" hidden></div>
      <div class="overlay" id="overlay" hidden></div>
    </div>
    <aside>
      <div class="camwrap"><video class="cam" autoplay muted playsinline></video><div class="hint" id="hint">${h(HINTS[S.validation.code] || '')}</div></div>
      <div class="stats">
        <div><small>Raid</small><b id="raidno">${p.match.raidNo + 1}/${p.match.raidsTotal}</b></div>
        <div><small>Clock</small><b id="clock">30.0</b></div>
        <div><small>Cant</small><b id="cant">0.0</b></div>
        <div><small>Reviews</small><b id="revs">${p.match.reviewsLeft}</b></div>
      </div>
      <canvas id="evidence" width="360" height="150"></canvas>
      <p class="umpire-mode">${p.cfg.mode === 'both' ? 'Umpire is watching your chant and your chest' : p.cfg.mode === 'chant-only' ? 'Umpire: chant only (chest witness off)' : 'Umpire: chest only (chant witness off)'}</p>
      <p class="keys">${S.controls === 'switch'
        ? 'Hands-free: start chanting and the raider goes in by itself. Press your switch (any key or a click) to turn for home. Keep your body still.'
        : 'Start chanting, then press <kbd>→</kbd> to cross the midline. Steer with <kbd>←</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd> or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>. Keep your body still.'}</p>
    </aside>
  </main>`);
  wireHeader();
  if (S.raid.doOrDie) { banner('Do-or-die raid: score or you’re out', 'warn'); say('doOrDie', { force: true }); }
  else banner('Start chanting, then cross the midline', 'info');
  S.last = performance.now();
  requestAnimationFrame(loop);
}

function banner(text, kind = 'info') {
  const b = $('banner'); if (!b) return;
  b.textContent = text; b.className = `banner ${kind}`; b.hidden = !text;
}

function input() {
  const k = S.keys;
  return {
    dx: (k.ArrowRight || k.d ? 1 : 0) - (k.ArrowLeft || k.a ? 1 : 0),
    dy: (k.ArrowDown || k.s ? 1 : 0) - (k.ArrowUp || k.w ? 1 : 0),
  };
}

function loop(ts) {
  if (S.screen !== 'raid' || !S.raid) return;
  const dt = Math.min(50, ts - S.last); S.last = ts;
  const now = Date.now();
  const raid = S.raid, u = S.umpire, m = P().match;
  if (raid.phase !== 'done') {
    let call = u.tick(now);
    if (raid.phase === 'ready' && call.state === 'out') { S.umpire = newUmpire(now); call = { state: 'ok', chanting: false, talkRatio: 0 }; }
    S.call = call;
    const before = raid.antis.filter((a) => a.touched).length;
    const phaseBefore = raid.phase;
    const inp = S.controls === 'switch' ? (call.chanting || raid.phase !== 'ready' ? autopilot(raid, { turnHome: S.switchPressed }) : { dx: 0, dy: 0 }) : input();
    step(raid, m, dt, inp, call, P().cfg.pace || 1);
    if (phaseBefore === 'ready' && raid.phase === 'raiding') { S.cantStart = now; banner(''); once('enter'); }
    const nowTouched = raid.antis.filter((a) => a.touched).length;
    if (nowTouched > before) { blip(1040); once('touch'); ledFlash(nowTouched >= 3 ? 'SUPER RAID ON!' : `TOUCH  ×${nowTouched}`); }
    if (raid.bonus && !S.said.bonus) ledFlash('BONUS POINT!');
    if (raid.bonus) once('bonus');
    if (raid.antis.some((a) => a.in && a.holding)) { if (!S.said.hold) { ledFlash('HELD!  KEEP THE CANT', '#ff9f43'); S.shakeUntil = performance.now() + 250; } once('hold'); }
    if (raid.phase === 'ready' && raid.waitingForCant) banner(call.state === 'review' ? 'Third umpire: the camera can’t see you clearly' : 'Chant first! The cant must begin before you touch their court.', 'warn');
    if (raid.phase === 'raiding') {
      if (call.state === 'review') {
        S.reviewSince ??= now;
        banner('Third umpire: checking the camera. Raid paused, nobody is out.', 'review'); once('review');
        if (now - S.reviewSince > 4000) return noRaid();
      } else if (S.reviewSince != null) { S.reviewSince = null; banner(''); }
    }
    if (raid.phase === 'done') endRaid(now);
  }
  draw(now);
  requestAnimationFrame(loop); // keeps drawing after the raid: OUT stamp, confetti, LED boards
}

function once(kind) { if (!S.said[kind]) { S.said[kind] = true; say(kind); } }
function ledFlash(text, color = '#ffd23f', ms = 1400) { S.led = { text, color, until: performance.now() + ms }; }

function draw(now) {
  const c = $('court'); if (!c) return;
  // 30 fps is plenty for the court and leaves the CPU to SmartSpectra.
  const t = performance.now(); if (t - (S.drawnAt || 0) < 32) return; S.drawnAt = t;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const pnow = performance.now();
  drawCourt(c.getContext('2d'), c.width, c.height, S.raid, {
    now: pnow,
    chanting: S.call?.chanting && S.call.state === 'ok' && S.raid.phase !== 'done',
    out: S.call?.state === 'out', review: S.call?.state === 'review', reduceMotion: reduce,
    doneAt: S.doneAt, shakeUntil: S.shakeUntil,
    ledFlash: S.led && pnow < S.led.until ? S.led : (S.call?.state === 'review' ? { text: 'THIRD UMPIRE  ·  CHECKING THE CAMERA', color: '#a78bfa' } : S.raid.doOrDie && S.raid.phase !== 'done' ? { text: 'DO  OR  DIE', color: '#ff3b3b' } : null),
  });
  const e = $('evidence'); if (e) drawEvidence(e.getContext('2d'), e.width, e.height, S.umpire, S.raid.phase === 'done' && S.cantEnd ? S.cantEnd : now, S.call);
  if ($('clock')) $('clock').textContent = raidClock(S.raid).toFixed(1);
  if ($('cant')) $('cant').textContent = S.cantStart ? sec((S.raid.phase === 'done' ? S.cantEnd ?? now : now) - S.cantStart) : '0.0';
}

function noRaid() {
  banner('');
  overlay(`<h2>No raid</h2><p>The camera couldn't see you for 4 seconds, so the umpire won't guess. This raid is replayed. Nobody is out.</p>
  <p class="small muted">${h(HINTS[S.validation.code] || '')}</p><button class="primary" id="next">Replay raid (Space)</button>`, 'tv');
  S.raid.phase = 'done';
  $('next').onclick = () => raidScreen();
}

function overlay(html, kind = '') { const o = $('overlay'); o.innerHTML = `<div class="sheet ${kind}">${html}</div>`; o.hidden = false; }

function endRaid(now) {
  const p = P(), raid = S.raid, r = raid.result;
  S.cantEnd = now;
  S.doneAt = performance.now();
  const cantMs = S.cantStart ? now - S.cantStart : 0;
  if (r.how !== 'cant-lost' && r.how !== 'time') { p.bestCantMs = Math.max(p.bestCantMs, cantMs); }
  if (cantMs > store.get('bestCantMs', 0) && r.how === 'home') store.set('bestCantMs', cantMs);
  if (r.how === 'cant-lost' || r.how === 'time' || r.how === 'baulk' || r.how === 'do-or-die-empty') { whistle(); caption('[referee’s whistle]'); } else if (r.you) { roar(); caption('[crowd roars]'); }
  if (r.how === 'cant-lost' || r.how === 'time' || r.how === 'baulk' || r.how === 'do-or-die-empty') { S.shakeUntil = performance.now() + 380; ledFlash('OUT!', '#ff3b3b', 2500); }
  else if (r.allOut) ledFlash('ALL OUT!  +2', '#3ddc84', 3000);
  else if (r.you >= 3) ledFlash(`SUPER RAID!  +${r.you}`, '#3ddc84', 3000);
  else if (r.you) ledFlash(`SAFE!  +${r.you}`, '#3ddc84', 2500);
  if (r.allOut) say('allOut', { force: true });
  else if (r.how === 'cant-lost') say(r.reason === 'breath' ? 'outBreath' : 'outSilence', { force: true });
  else if (r.how === 'home') say(r.you ? 'home' : 'empty', { force: true });
  draw(now);
  const title = {
    home: r.you ? `+${r.you} point${r.you > 1 ? 's' : ''}! Safe home.` : 'Safe home, empty raid',
    'cant-lost': r.reason === 'breath' ? 'OUT: you took a breath' : 'OUT: the chant stopped',
    time: 'OUT: the 30-second raid clock ran out',
    baulk: 'Failed raid: you didn’t cross the baulk line or touch anyone',
    'do-or-die-empty': 'Do-or-die raid came back empty: out',
  }[r.how];
  const why = r.how === 'cant-lost'
    ? (r.reason === 'breath' ? 'Both witnesses agreed: your chest rose like a breath at the moment your chant stopped.' : 'The chant witness heard nothing for 0.9 s.')
    : '';
  const flags = S.umpire.events.filter((e) => e.kind === 'flag').length;
  const reviews = S.umpire.events.filter((e) => e.kind === 'review').length;
  // freeze the evidence for the raid card
  const ev = $('evidence'); if (ev) drawEvidence(ev.getContext('2d'), ev.width, ev.height, S.umpire, now, S.call);
  if ($('board')) $('board').innerHTML = scoreboard();
  // let the moment land on the court (OUT stamp / confetti) before the card
  const raidRef = S.raid;
  setTimeout(() => { if (S.raid === raidRef && S.screen === 'raid') raidCard(p, r, title, why, flags, reviews, cantMs); }, 1150);
}

function raidCard(p, r, title, why, flags, reviews, cantMs) {
  const over = matchOver(p.match);
  const next = S.mode === 'hotseat' ? nextTurnLabel() : over ? 'See the scorecard' : 'Next raid';
  const rev = r.how === 'cant-lost' ? replayEvidence(S.umpire) : null;
  overlay(`${rev ? '<canvas id="replay" width="760" height="300"></canvas>' : ''}<h2>${h(title)}</h2>${why ? `<p>${why}</p>` : ''}
    <div class="facts"><span><b>${sec(cantMs)} s</b>Cant</span><span><b>${r.touched}</b>Touched</span>${r.bonus ? '<span><b>+1</b>Bonus</span>' : ''}${r.allOut ? '<span><b>+2</b>All out</span>' : ''}</div>
    <p class="small muted">${flags ? `${flags} chest rise${flags > 1 ? 's' : ''} while you kept chanting: no call (yellow marks). ` : ''}${reviews ? `${reviews} third-umpire review${reviews > 1 ? 's' : ''}: raid paused, never out.` : ''}</p>
    ${rev && p.match.reviewsLeft > 0 ? `<div class="challenge" id="chal"><span>Think the umpire got it wrong? Like a PKL video review: watch the replay and judge it yourself. <b>${p.match.reviewsLeft} review${p.match.reviewsLeft > 1 ? 's' : ''} left.</b></span>
      <button id="ch-right">Umpire was right</button><button id="ch-wrong">I didn’t breathe: overturn</button></div>` : ''}
    <button class="primary" id="next">${next} (Space)</button>`, r.how === 'home' ? (r.you ? 'safe' : '') : 'out');
  $('next').onclick = advance;
  $('board').innerHTML = scoreboard();
  if (rev) {
    playReplay($('replay'), rev);
    const rec = umpireRecord();
    rec.outs += 1; saveRecord(rec);
    const decide = (overturn) => {
      p.match.reviewsLeft -= 1;
      const R = umpireRecord(); R.challenged += 1; if (overturn) R.overturned += 1; saveRecord(R);
      p.match.calls.push({ reason: r.reason, challenged: true, overturned: overturn });
      if (overturn) {
        // Overturned: the raider was safe. Undo the antis' point; the raid ends empty.
        p.match.antis -= r.antis; r.antis = 0; r.how = 'overturned';
        $('chal').innerHTML = '<b>Overturned.</b> Raider safe, no point to the antis. Noted in the umpire’s record.';
        say('home', { force: true });
      } else {
        $('chal').innerHTML = '<b>Umpire upheld.</b> Noted in the umpire’s record.';
      }
      $('board').innerHTML = scoreboard();
      if ($('revs')) $('revs').textContent = p.match.reviewsLeft;
    };
    if ($('ch-right')) { $('ch-right').onclick = () => decide(false); $('ch-wrong').onclick = () => decide(true); }
    else p.match.calls.push({ reason: r.reason, challenged: false });
  }
}

function nextTurnLabel() {
  const done = S.players.every((p) => matchOver(p.match));
  return done ? 'See the scorecard' : `Pass the laptop to ${h(S.players[(S.turn + 1) % S.players.length].name)}`;
}

function advance() {
  if (S.mode === 'hotseat') {
    if (S.players.every((p) => matchOver(p.match))) return scorecard();
    S.turn = (S.turn + 1) % S.players.length;
    if (matchOver(P().match)) S.turn = (S.turn + 1) % S.players.length;
    const p = P();
    if (!p.consented) return consent();
    return handover();
  }
  if (matchOver(P().match)) return scorecard();
  raidScreen();
}

function handover() {
  S.screen = 'handover';
  render(`${header()}<main class="page narrow center"><h1>${h(P().name)}, your raid</h1>
  <p>Only ${h(P().name)} should be in front of the camera now.</p>
  <button class="primary" id="go">I'm in position (Space)</button></main>`);
  wireHeader(); $('go').onclick = () => (P().cfg ? raidScreen() : toss());
}

/* ---------------- scorecard (keepsake) ---------------- */

async function scorecard() {
  S.screen = 'score';
  await cameraOff();
  const rows = S.players.map((p) => ({ name: p.name, you: p.match.you, antis: p.match.antis, best: p.bestCantMs, raids: p.match.history }));
  render(`${header()}<main class="page center"><h1>Full time</h1>
    <canvas id="card" width="900" height="${150 + rows.length * 160}"></canvas>
    <div class="row center"><button id="save">Save scorecard image</button><button class="primary" id="again">Play again</button><button class="ghost" id="home">Home</button></div>
    <p class="small muted">The camera is off. The scorecard has scores and cant times only.</p>
    ${(() => { const R = umpireRecord(); const m = S.players.flatMap((p) => p.match.calls);
      return `<p class="record">Umpire’s record this match: <b>${m.length}</b> out${m.length === 1 ? '' : 's'} called, <b>${m.filter((c) => c.challenged).length}</b> challenged, <b>${m.filter((c) => c.overturned).length}</b> overturned.<br>
      <span class="small muted">On this laptop so far: ${R.outs} outs, ${R.challenged} challenged, ${R.overturned} overturned.</span></p>`; })()}</main>`);
  wireHeader();
  const c = $('card'), g = c.getContext('2d');
  const CH = c.height;
  const D = (w, px) => `${w} ${px}px ${FONT}`;
  g.fillStyle = '#0a1130'; g.fillRect(0, 0, 900, CH);
  g.fillStyle = '#1f55c8'; g.beginPath(); g.moveTo(0, 0); g.lineTo(560, 0); g.lineTo(530, 96); g.lineTo(0, 96); g.fill();
  g.fillStyle = '#ffb627'; g.fillRect(0, 96, 900, 5);
  g.fillStyle = '#f4f1e6'; g.font = D(600, 64); g.fillText('Hu-Tu-Tu', 32, 74);
  g.font = '500 18px Hind, system-ui'; g.fillStyle = '#d4defa'; g.fillText('Full time', 250, 46); g.fillText('kabaddi on one real breath', 250, 70);
  g.textAlign = 'right'; g.fillStyle = '#a9b6da'; g.fillText(new Date().toLocaleDateString(), 868, 60); g.textAlign = 'left';
  rows.forEach((r, i) => {
    const y = 150 + i * 160;
    g.fillStyle = '#f4f1e6'; g.font = D(500, 40); g.fillText(r.name, 32, y + 6);
    g.font = D(600, 96); g.fillStyle = '#ffb627'; g.fillText(`${r.you}`, 32, y + 100);
    const w = g.measureText(`${r.you}`).width;
    g.fillStyle = '#a9b6da'; g.font = '500 17px Hind, system-ui';
    g.fillText(`points, antis ${r.antis}`, 48 + w, y + 70); g.fillText(`longest cant ${sec(r.best)} s`, 48 + w, y + 94);
    r.raids.forEach((x, k) => {
      const bx = 440 + k * 62, by = y + 34;
      g.fillStyle = x.how === 'home' && x.you ? '#2ed47a' : x.how === 'home' ? '#2b3b74' : x.how === 'overturned' ? '#9b7bff' : '#ff4436';
      g.beginPath(); g.moveTo(bx + 8, by); g.lineTo(bx + 58, by); g.lineTo(bx + 50, by + 52); g.lineTo(bx, by + 52); g.fill();
      g.fillStyle = x.how === 'home' && !x.you ? '#f4f1e6' : '#0a1130'; g.font = D(600, 28); g.textAlign = 'center';
      g.fillText(x.you ? `+${x.you}` : x.how === 'home' ? '0' : x.how === 'overturned' ? 'Safe' : 'Out', bx + 29, by + 37); g.textAlign = 'left';
      g.fillStyle = '#a9b6da'; g.font = '500 13px Hind, system-ui'; g.fillText(`R${k + 1}`, bx + 16, by - 8);
    });
    if (i < rows.length - 1) { g.fillStyle = '#2b3b74'; g.fillRect(32, y + 124, 836, 1); }
  });
  $('save').onclick = () => { const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = 'hu-tu-tu-scorecard.png'; a.click(); };
  $('again').onclick = () => { S.players.forEach((p) => { p.match = freshMatch(); p.bestCantMs = 0; }); S.turn = 0; cameraOn().then(() => (P().cfg ? raidScreen() : toss())); };
  $('home').onclick = home;
}

/* ---------------- umpire test (the proof) ---------------- */
// 8 cue trials: chant, and when the screen says BREATHE IN, stop and breathe in.
//   The umpire should call "out: breath" quickly.
// 4 control trials: chant steadily for 8 s with no cue.
//   The umpire should call nothing.
function umpireTest() {
  S.screen = 'test';
  const trials = [...Array(8).fill('cue'), ...Array(4).fill('control')].sort(() => Math.random() - 0.5);
  S.test = { trials, i: 0, results: [] };
  render(`${header()}<main class="toss"><div class="camwrap"><video class="cam" autoplay muted playsinline></video><div class="hint" id="hint"></div></div>
  <div class="steps"><h1>Umpire test</h1>
  <p class="muted">12 short trials check the umpire against you. In 8 of them the screen will tell you to breathe in; in 4 it won't. Nothing is saved unless you export it.</p>
  <div class="big" id="cue">Press Space to begin trial 1</div><div class="meter"><div id="bar"></div></div>
  <canvas id="evidence" width="360" height="150"></canvas>
  <div id="tally" class="small muted"></div></div></main>`);
  wireHeader();
  S.waitSpace = () => runTrial();
}

async function runTrial() {
  const T = S.test; if (!T) return;
  const kind = T.trials[T.i];
  S.waitSpace = null;
  const cue = $('cue');
  cue.textContent = 'Start chanting kabaddi-kabaddi…';
  S.umpire = newUmpire(Date.now());
  const ev = $('evidence');
  const paint = () => { if (ev && S.umpire) drawEvidence(ev.getContext('2d'), ev.width, ev.height, S.umpire, Date.now(), S.call); };
  // wait for the chant
  const heard = await waitFor(() => { S.call = S.umpire.tick(Date.now()); if (S.call.state === 'out') S.umpire = newUmpire(Date.now()); paint(); return S.call.chanting; }, null, 15000);
  if (!heard) { cue.textContent = 'The umpire didn’t hear a chant. Press Space to try this trial again.'; S.waitSpace = () => runTrial(); return; }
  const t0 = Date.now();
  const cueAfter = kind === 'cue' ? 3000 + Math.random() * 4000 : null;
  let cueAt = null, outAt = null, reason = null, reviews = 0, wasReview = false;
  while (true) {
    const now = Date.now();
    S.call = S.umpire.tick(now); paint();
    if (S.call.state === 'review' && !wasReview) reviews++;
    wasReview = S.call.state === 'review';
    if (S.call.state === 'out') { outAt = now; reason = S.call.reason; break; }
    if (kind === 'cue' && cueAt == null && now - t0 >= cueAfter) { cueAt = now; cue.textContent = 'BREATHE IN NOW'; cue.classList.add('alarm'); }
    if (kind === 'cue' && cueAt != null && now - cueAt > 4000) break;
    if (kind === 'control') { cue.textContent = `Keep chanting… ${Math.ceil((8000 - (now - t0)) / 1000)}`; if (now - t0 >= 8000) break; }
    $('bar').style.width = `${Math.min(100, ((now - t0) / (kind === 'cue' ? 11000 : 8000)) * 100)}%`;
    await sleep(33);
  }
  cue.classList.remove('alarm');
  const res = { trial: T.i + 1, kind, cueMs: cueAt ? cueAt - t0 : null, outMs: outAt ? outAt - t0 : null, latencyMs: cueAt && outAt ? outAt - cueAt : null, reason, reviews, mode: P().cfg.mode };
  res.verdict = kind === 'cue' ? (outAt && cueAt && outAt >= cueAt && reason === 'breath' ? 'caught' : outAt && outAt >= (cueAt ?? Infinity) ? 'caught-as-silence' : outAt ? 'early-out' : 'missed')
                               : (outAt ? 'false-out' : 'no-call');
  T.results.push(res);
  T.i++;
  $('tally').innerHTML = T.results.map((r) => `#${r.trial} ${r.kind}: <b>${r.verdict}</b>${r.latencyMs != null ? ` in ${r.latencyMs} ms` : ''}`).join('<br>');
  if (T.i >= T.trials.length) return testResults();
  cue.textContent = `Rest. Press Space for trial ${T.i + 1} of ${T.trials.length}`;
  S.waitSpace = () => runTrial();
}

async function testResults() {
  const R = S.test.results;
  await cameraOff();
  const cues = R.filter((r) => r.kind === 'cue'), ctrls = R.filter((r) => r.kind === 'control');
  const caught = cues.filter((r) => r.verdict === 'caught').length;
  const asSilence = cues.filter((r) => r.verdict === 'caught-as-silence').length;
  const lat = cues.filter((r) => r.latencyMs != null && r.verdict.startsWith('caught')).map((r) => r.latencyMs).sort((a, b) => a - b);
  const med = lat.length ? lat[lat.length >> 1] : null;
  const falseOuts = ctrls.filter((r) => r.verdict === 'false-out').length;
  render(`${header()}<main class="page narrow"><h1>Umpire test results</h1>
  <table><tr><th>Breathe-in cues caught as "out: breath"</th><td><b>${caught} / ${cues.length}</b></td></tr>
  <tr><th>Caught, but called as "chant stopped"</th><td>${asSilence}</td></tr>
  <tr><th>Median time from cue to call</th><td>${med != null ? med + ' ms' : '—'} <span class="muted small">(includes your reaction time)</span></td></tr>
  <tr><th>Control trials wrongly called out</th><td><b>${falseOuts} / ${ctrls.length}</b></td></tr>
  <tr><th>Third-umpire reviews</th><td>${R.reduce((s, r) => s + r.reviews, 0)}</td></tr>
  <tr><th>Umpire mode</th><td>${h(P().cfg.mode)}</td></tr></table>
  <p class="small muted">Nothing has been saved. "Export" downloads these numbers (no video, no traces) as a JSON file.</p>
  <div class="row"><button id="exp">Export results</button><span class="spacer"></span><button class="primary" id="home">Home</button></div></main>`);
  wireHeader();
  $('exp').onclick = () => {
    const blob = new Blob([JSON.stringify({ app: 'hu-tu-tu', demo: DEMO, at: new Date().toISOString(), results: R }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `umpire-test-${Date.now()}.json`; a.click();
  };
  $('home').onclick = home;
}

/* ---------------- keys ---------------- */

window.addEventListener('keydown', (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  S.keys[k] = true;
  if (k.startsWith('Arrow') || k === ' ') e.preventDefault();
  const demoKey = DEMO && (k === 'c' || k === 'b' || k === 'v');
  if (S.controls === 'switch' && S.screen === 'raid' && S.raid && S.raid.phase === 'raiding' && !demoKey && !e.repeat) { S.switchPressed = true; return; }
  if (k === ' ' || k === 'Enter') {
    if (S.waitSpace) return S.waitSpace();
    const next = $('next') || (S.screen === 'handover' && $('go'));
    if (next) next.click();
  }
});
window.addEventListener('pointerdown', (e) => {
  if (S.controls === 'switch' && S.screen === 'raid' && S.raid?.phase === 'raiding' && e.target.id === 'court') S.switchPressed = true;
});
window.addEventListener('keyup', (e) => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; S.keys[k] = false; });
window.addEventListener('beforeunload', () => { S.sensor?.stop(); });

// Wait (briefly) for the bundled fonts, so canvas text uses them from the first frame.
Promise.race([
  Promise.all(['500 20px Teko', '600 20px Teko', '600 20px Teko', '400 16px Hind', '600 16px Hind'].map((f) => document.fonts?.load(f, 'Hu-Tu-Tu kabaddi'))),
  new Promise((r) => setTimeout(r, 1200)),
]).catch(() => {}).finally(home);
