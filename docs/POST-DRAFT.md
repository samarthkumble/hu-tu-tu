---
title: "Hu-Tu-Tu: kabaddi on one real breath, and my webcam is the umpire"
published: false
tags: devchallenge, presagechallenge, gamedev, a11y
cover_image: https://raw.githubusercontent.com/samarthkumble/hu-tu-tu/main/docs/cover.png
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09)*

## What I Built

India's NCERT Class 4 textbook has a chapter called *Hu Tu Tu, Hu Tu Tu*. Shyamala is raiding in kabaddi. Her opponents hold her, she touches the centre line, and their whole team is out. Then Rosy says Shyamala took a breath in between, so it shouldn't count. Shyamala says she didn't. Big argument. The chapter even asks the reader: *how many times can you say "kabaddi" in one breath?*

That argument is the whole game. A kabaddi raider may attack for **exactly one breath**, and proves it by chanting *kabaddi-kabaddi-kabaddi* without a break: the **cant**. Stop the chant, or breathe in, and you're out. Nobody can *see* a breath, so every playground ends up shouting about it.

**Hu-Tu-Tu** is a kabaddi raid where my laptop's webcam is the umpire. The Presage SmartSpectra SDK gives it two signals, and I ask it for nothing else:

- **the chant:** SmartSpectra's *talking* signal, read from your face (the microphone is never opened)
- **the chest:** SmartSpectra's chest-movement trace, which rises when you breathe in

You steer the raider with the arrow keys, or play **hands-free with one switch**. There is no stamina bar. **You are the stamina bar.**

![Hu-Tu-Tu: a raid, a touch, then the third umpire's breath review](https://raw.githubusercontent.com/samarthkumble/hu-tu-tu/main/docs/demo.gif)

▶ **Try it in your browser in 10 seconds:** [samarthkumble.github.io/hu-tu-tu](https://samarthkumble.github.io/hu-tu-tu/). That's demo mode with on-screen buttons and synthetic signals; the real game runs on your camera in the desktop app.

## Demo

{% embed https://youtu.be/a6QkXj9SgSI %}

*(Live camera and real SmartSpectra signals on my laptop: 18.8 s on one breath, a safe raid, an out with its replay, and a raid paused when I leaned out of the camera. I edited the recording: waiting is sped up, and I added zooms, captions and an AI-generated voiceover. You hear my chant only because the screen recorder used my mic; the game itself never opens the microphone.)*

## Code

{% embed https://github.com/samarthkumble/hu-tu-tu %}

`npm run demo` plays the whole game with no camera, no key and no credits. `npm test` runs the umpire, warm-up, game-rule and PKL-balance tests.

## How It Responds to Human Signals

### 1. The warm-up asks the NCERT question

Before your first raid, the umpire watches 18 seconds of normal breathing to learn how big *your* breath looks on camera. Then comes the **one-breath challenge**: chant *kabaddi* on one breath for as long as is comfortable.

That one challenge does three jobs:
- It answers the textbook question. Mine: "18.8 s of kabaddi on one breath".
- At the moment you stop, everyone takes a breath. If the chest signal can't see *that* breath on your camera, it won't see a gasp mid-raid either, so the umpire switches it off and tells you. **The self-test is built into play.**
- It sets **breath-fair pacing**. A raid has to fit in one breath, so a shorter breath gets a quicker court and a longer one a slower, harder court. Fair for every pair of lungs.

### 2. The umpire's rule, in code

| Call | When |
|---|---|
| **Out: breath** | The chest rose by 40% of your normal breath **and** the chant stopped at the same moment |
| **Out: silence** | The chant stopped for 0.9 s |
| **No call** | The chest rose but the chant carried on (one signal isn't enough) |
| **Third-umpire review** | The camera lost you: the raid **freezes** |

You can't say "kabaddi" while breathing in, so both signals have to agree before anyone is out. And the rule everything is built around:

> **A bad camera signal can pause a raid. It can never get you out.**

```js
// src/umpire.js (trimmed)
if (badValidation || noSamples || glitch) return this.review(t);   // pause, never out
const agree = silentFor >= 150 && this.inhaleAt >= this.lastHeard - 700;
if (agree) return this.out(t, 'breath');                            // both signals
if (silentFor >= 900) return this.out(t, 'silence');
```

### 3. The third umpire and your challenges

After every out, a **DRS-style replay** slows your chest trace and chant to 0.75×, with a tick as each signal confirms the call. Then, like a PKL video review, you get **two challenges a match**: if you're sure you didn't breathe, overturn it. Every out and every challenge goes into **the umpire's record** on the scorecard.

![Third-umpire breath review](https://raw.githubusercontent.com/samarthkumble/hu-tu-tu/main/docs/screenshot-replay.png)

My November readings weren't accurate enough to trust as a scorecard: bad evening light, the camera's own warnings, and jumps whenever someone moved. So this time the umpire doesn't ask you to trust its numbers. It shows its evidence, and the person playing gets the last word. In the demo match, the umpire called one out (the chant stopped), I watched the replay and agreed, and when I leaned out of the camera the raid froze and was replayed with nobody out.

### 4. The antis are tuned against real Pro Kabaddi

I wanted the antis to feel like kabaddi, not like a video-game difficulty slider. A published analysis of **653 PKL matches over 7 seasons** puts raids at 34% successful and 43% empty, with the rest ending with the raider out. So `npm run balance` plays 6,000 simulated raids: each raider has a different breath, plays at the pace the game would give that breath, and mixes raid intents. I tuned the antis' evasion, tackles and grip against PKL:

| | Successful | Empty | Raider out |
|---|---|---|---|
| **Pro Kabaddi** (653 matches) | 34.0% | 43.4% | 22.6% |
| **Hu-Tu-Tu** (6,000 simulated raids) | 51.1% | 29.8% | 19.0% |

The raider-out rate lands within about 4 points of the pros. People at a laptop score more often than PKL professionals, and I left it that way on purpose: it's more fun. A test stops the tuning from drifting.

### 5. SDK integration

Electron and `@smartspectra/node-sdk` 3.5.0: `bindSmartSpectraIpc(win)` in the main process, the SDK's preload, and the renderer `SmartSpectraSDK` with `requestedMetrics: [0, 13]` (chest trace and talking, nothing else) and `enableTelemetry: false`. SDK timestamps are microseconds on their own clock, so the wrapper maps every sample onto `Date.now()` before the umpire sees it.

**Things the SDK taught me** (on my Windows laptop webcam):
- The chest trace arrives about 25 times a second and rises on the inhale.
- The talking flag flickers in 30–100 ms bursts, so the umpire reads the last 0.8 s, not one frame.
- When someone shifts, the chest trace **jumps and slowly drifts back**. A jump bigger than any breath is treated as a camera glitch: a brief pause, never an out. The warm-up skips those stretches too.
- The SDK can say "frame rate too low" for a whole session while the chest trace stays usable, so the umpire pauses only for statuses that really break the evidence (no face, two faces, chest out of view, movement, camera adjusting).
- If the frame rate stays low, SDK 3.5 ends the session (error 14). On my laptop that happened after 70 to 100 seconds at the default 1280×720, even though the webcam itself delivered 27 to 28 fps: the bottleneck was processing, not the camera. Opening the camera myself at 640×480 (`useMediaStream`) and drawing the court at 30 fps instead of 60 fixed it. If it still happens, the next raid restarts the camera, because the SDK asks for a player-initiated restart, never an automatic one.

## Prize Categories

**Best Game or Interactive Experience.** The live signals *are* the controller. Your chant opens the midline: the game won't let you in until the umpire hears you, which is the real kabaddi rule. Your breath is the only clock that matters. When antis grab you, you can only drag yourself home for as long as your lungs last. It's tense in your body, not on a bar: 18.8 seconds of *kabaddi-kabaddi* while three antis close in feels exactly like the playground. On top of that: a PKL-style arena with LED boards, spoken and captioned commentary, do-or-die raids, all outs, a keepsake scorecard, and pass-the-laptop mode for two players.

**Best Accessibility or Wellbeing Use.** It's for people who can't, or would rather not, use a keyboard and mouse. In **one-switch mode** the raider runs itself, and the whole game is played with your breath plus one input: any key, a click, or an accessibility switch. Switch access is how many people with limited hand movement use computers. **Breath-fair pacing** means a shorter breath still gets a winnable raid. Every line and sound is **captioned**, the voice can be muted, focus is always visible, reduced motion is respected, and the camera never decides anything about you when it can't see you clearly. The warm-up says it plainly: chant only as long as is comfortable.

## Consent and Data Handling

- **Consent:** before the camera starts, each player ticks five boxes: 18+, it's a game and not a health check, when the camera runs, what is kept, and that only they are in view. In pass-the-laptop mode each player consents separately.
- **Minimal data:** the app asks SmartSpectra for **two signals only**, chest movement and talking. It doesn't even request pulse.
- **Camera:** runs only during the warm-up, raids and the umpire test, with a red "Camera on" badge; "Stop camera" ends it at once. Electron grants camera access only to the app's own page, and **never the microphone**.
- **Processing and telemetry:** SmartSpectra processes video on the laptop and contacts Presage only to authorise the API key. SDK telemetry is off (`enableTelemetry: false`).
- **Storage and retention:** only your best cant time, settings and the umpire's record (counts), in the app's local storage. No video, images or signal data are ever stored.
- **Sharing:** nothing, unless you save a scorecard image, export umpire-test results, or press Record (the video is saved on your computer only).
- **Deletion:** clear the app's storage or delete the app; nothing exists anywhere else.
- **AI services:** none.
- It's a game. Nothing in it measures or says anything about health.
