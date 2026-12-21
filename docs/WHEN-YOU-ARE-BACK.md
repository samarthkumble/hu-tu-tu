# Samarth: what's left (about 45 minutes) · deadline 28 Dec, 1:29 PM IST

Everything below needs your camera, your key or your accounts.

## 1. Run it (10 min)
PowerShell in `Documents\hu-tu-tu`:
```powershell
npm install
copy ..\practical\.env .env      # reuses your Presage key from Practical
npm test
npm start
```
`npm run demo` works with no camera if you just want to look.

## 2. Record one match (15 min). No separate trial runs
Follow `docs\VIDEO-SCRIPT.md`: press **● Record demo**, click OK to hide your face if you want, and play. The file lands in Downloads.
- Daylight or a desk lamp in front of you; face **and** chest in view; body still.
- If the warm-up says "chant-only", that's fine: the game works fully on your chant.
- Use **Challenge** honestly after an out; the scorecard's umpire record is your proof line.
- If something feels wrong (outs you didn't earn, gasps it misses), tell Claude. The thresholds in `src\umpire.js` can be tuned.

## 3. Publish (20 min). Each public step only after you say so
1. Create the public repo `samarthkumble/hu-tu-tu` and push it (`.env` is git-ignored: check it isn't committed).
2. In the repo: Settings → Pages → Source: **GitHub Actions**. The browser demo then goes live at samarthkumble.github.io/hu-tu-tu.
3. Upload the video to YouTube (unlisted).
4. Fill the `[FILL]` parts of `docs\POST-DRAFT.md`. Upload `docs\demo.gif` and a live screenshot to the post.
5. Publish on DEV with tags `devchallenge, presagechallenge, gamedev, a11y`, then share the link (reactions break ties).

## Pre-publish checklist
- [ ] The video shows live signals, an out with the replay, a review, and the one-breath challenge
- [ ] The repo is public, the README setup works, and `.env` is not committed
- [ ] The browser demo link works
- [ ] Real numbers in the post (one-breath time, umpire record), no placeholders left
- [ ] Prize Categories names both categories
- [ ] Consent section present; no health or medical wording

Note: `docs\cover.png`, `docs\demo.gif` and `docs\screenshot-*.png` come from DEMO mode. Use live screenshots in the post where you can, or caption these as demo mode.
