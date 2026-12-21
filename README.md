# Hu-Tu-Tu

[![tests](https://github.com/samarthkumble/hu-tu-tu/actions/workflows/ci.yml/badge.svg)](https://github.com/samarthkumble/hu-tu-tu/actions/workflows/ci.yml)

**Kabaddi on one real breath. Your webcam is the umpire.**

▶ **[Watch the demo video](https://youtu.be/a6QkXj9SgSI)** (live camera, real signals)  
▶ **[Play the browser demo](https://samarthkumble.github.io/hu-tu-tu/)**: 10 seconds, no install (synthetic signals, on-screen buttons). The real game runs on your camera in the desktop app.

![Hu-Tu-Tu demo mode: a raid, a touch, then the umpire's breath review](docs/demo.gif)

In kabaddi a raider may attack for exactly one breath, and proves it by chanting *kabaddi-kabaddi-kabaddi* without a break (the "cant"). Stop the chant or breathe in, and you're out. Every playground argument about kabaddi is about that breath. India's NCERT Class 4 textbook has a whole chapter built around one ("Hu Tu Tu, Hu Tu Tu").

Hu-Tu-Tu settles it. The [Presage SmartSpectra SDK](https://github.com/Presage-Security/SmartSpectra) reads **two signals, and only two**, from an ordinary laptop webcam:

- **the chant**: SmartSpectra's *talking* signal, read from your face (the microphone is never used)
- **the chest**: SmartSpectra's chest-movement trace, which rises when you breathe in

You steer the raider with the arrow keys, or play **hands-free with one switch**. There is no stamina bar. **You are the stamina bar.**

> A game, not a health tool. Nothing here measures or says anything about health.

## How it plays
1. **Warm-up (under a minute).** The umpire learns how big *your* breath looks on camera. Then comes the **one-breath challenge**, the NCERT question: how long can you chant *kabaddi* on one breath? At the moment you stop, the umpire checks both signals live on your camera.
2. **Breath-fair pacing.** A raid has to fit in one breath, so the court pace is tuned to your one-breath time. Shorter breaths get a quicker court, longer ones a slower, harder court. Fair for every pair of lungs.
3. **Raid.** The cant must begin before you cross the midline; the game won't let you in until the umpire hears you. Touch antis and get home before your breath runs out. PKL rules apply: 30-second clock, baulk line, deliberate bonus, do-or-die, all out, super tackle.
4. **Third-umpire replay.** After every out, a cricket-DRS-style replay slows down your chest trace and chant, with a tick for each signal that confirms the call.
5. **Challenge the umpire.** Two PKL-style reviews per match. Watch the evidence and overturn a call you're sure is wrong. Every out and every challenge goes into **the umpire's record** on the scorecard.

## The umpire's rules
| Call | When |
|---|---|
| **Out: breath** | The chest rose by 40% of *your* normal breath **and** the chant stopped at the same moment. You can't say "kabaddi" while breathing in, so both signals must agree. |
| **Out: silence** | The chant stopped for 0.9 s. |
| **No call** | The chest rose but the chant carried on. One signal alone isn't enough. |
| **Third-umpire review** | The camera lost you (no face, two faces, chest out of view, movement, camera adjusting) or the chest trace jumped far more than any breath. The raid **freezes**; after 4 s it's replayed. |

**One rule runs the whole game: a bad camera signal can pause a raid. It can never get you out.** If a signal can't see you clearly in the warm-up, the umpire switches it off and tells you, rather than guessing.

## The antis are tuned against real Pro Kabaddi
`npm run balance` plays 6,000 simulated raids. Each simulated raider has a different breath, plays at the pace the game would give that breath, and mixes raid intents (going for a touch, going for the bonus, safe "probe" raids). The outcomes are compared with real PKL raids:

| | Successful | Empty | Raider out |
|---|---|---|---|
| **Pro Kabaddi** (653 matches, 7 seasons) | 34.0% | 43.4% | 22.6% |
| **Hu-Tu-Tu** (6,000 simulated raids) | 51.1% | 29.8% | 19.0% |

The raider-out rate matches PKL within about 4 points. People at a laptop score more often than PKL professionals, and I left it that way on purpose: it's more fun. A test keeps this tuning from drifting. PKL figures: *Notational Analysis of Pro Kabaddi League in the Perspective of the Teams' Achievement* (653 matches); team totals on myKhel agree (e.g. Bengaluru Bulls: 10,305 raids, 36% / 39% / 25%).

## Accessibility
- **One-switch mode.** The raider runs itself; your breath and one input (any key, a click, or an accessibility switch that sends a key) decide the raid.
- **Breath-fair pacing**, so shorter breaths still get a winnable raid.
- Every commentary line and sound is **captioned**; the voice can be muted.
- Full keyboard play, visible focus, and `prefers-reduced-motion` respected.

## Run it
Node 20+ (24 recommended), Windows x64, macOS Apple Silicon or Linux x64, and a webcam.
```bash
npm install
npm test               # umpire, warm-up, game rules, PKL balance
npm run demo           # no camera, no key, no credits (synthetic signals)
cp .env.example .env   # paste your key from https://physiology.presagetech.com/
npm start              # the real thing
```
Sit with a light in front of you, face **and** chest in view, and keep your body still (steer with the keys).

**Record demo** (header button) records this window, plus its sound on Windows, to a video file in your Downloads folder. **Hide my face** blurs the camera in the recording; the app still sees you.

## How it's built
- Electron + `@smartspectra/node-sdk` 3.5.0. `requestedMetrics: [0, 13]` (chest trace and talking only), `enableTelemetry: false`.
- `src/umpire.js`: the two-signal umpire. `src/calibrate.js`: warm-up, one-breath challenge, fallbacks and pacing. `src/game.js`: court, antis, PKL scoring, one-switch autopilot. `src/render.js`: the arena. `src/replay.js`: the third umpire. `scripts/balance.mjs`: the PKL tuning.
- Tests cover the two-signal agreement, review never giving an out, glitch rejection, warm-up fallbacks, pacing, PKL rules and the PKL balance.

## Consent and data handling
- **Consent:** each player ticks five boxes before the camera starts (18+, a game not a health check, when the camera runs, what is kept, only they are in view). In pass-the-laptop mode, each player consents separately.
- **Minimal data:** the app asks SmartSpectra for **two signals only**, chest movement and talking. It doesn't even request pulse.
- **Camera:** runs only during the warm-up, raids and the umpire test, with a red badge; "Stop camera" ends it at once. Electron grants camera access only to the app's own page, and **never the microphone**.
- **Processing:** SmartSpectra processes video on the laptop and contacts Presage only to authorise the API key. SDK telemetry is **off**.
- **Stored:** only your best cant time, settings and the umpire's record (counts of outs and challenges), in local storage. No video, images or signal data.
- **Shared:** nothing, unless *you* save a scorecard image, export umpire-test results, or record a demo video (saved to your computer only).
- **Deletion:** clear the app's storage or delete the app.
- **AI services:** none.

## License

Fonts: [Teko](https://fonts.google.com/specimen/Teko) and [Hind](https://fonts.google.com/specimen/Hind) by the Indian Type Foundry, bundled in `fonts/` under the SIL Open Font License.
MIT. The SmartSpectra SDK is © Presage Technologies under its own license.
