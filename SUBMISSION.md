# StrukKu — submission checklist

Event: **VisionPsy Hackathon: Build Agents That See** (DoraHacks, Tether QVAC)
Track: **01 · Everyday apps**
Deadline: **2027-01-17 16:00 UTC** (= 2027-01-17 23:00 WIB) — registration and
submissions close; submissions open 2027-01-11 12:00 UTC.
Prizes: 1st 1,250 / 2nd 750 / 3rd 500 / Community Reach 250 USDT.
Judging: task completion 40 · VisionPsy2 contribution 25 · reproducibility 20 ·
difficult cases 10 · demo clarity 5.

## Required deliverables

- [ ] **Public repo** (GitHub/GitLab/Bitbucket) with setup + run commands
      → README is ready; needs Vivo to create the repo and push.
      Confirm `models/`, `llama.cpp-bin/`, `*.gguf` stay gitignored (weights never committed).
- [ ] **Demo video ≤ 2 minutes**, playable without login
      → script ready in `DEMO-VIDEO-SCRIPT.md`; record after real model runs.
- [ ] **RESULTS.md — 3 examples** incl. one blurry/confusing: image, expected,
      original model answer, final result, corrections marked
      → template + ground truth ready; fill from real VisionPsy2 runs (see RESULTS.md).
- [ ] Register + submit on DoraHacks (Vivo's account — his step, not automated).

## Before submitting

- [ ] Run the real model on all 3 samples; paste raw answers verbatim (errors included).
- [ ] Record per run: model file/quant, mmproj, llama.cpp build, hardware, latency, date.
- [ ] Verify a fresh clone runs: `node server.js` (demo) and the README model path.
- [ ] `node --test` green (15 tests).
- [ ] Screenshot in README (`demo-screenshot.png`) matches current UI.
- [ ] Video shows: clean ✅ → blurry misread flagged → 1-field correction → promo
      receipt → CSV export; state clearly that inference is local VisionPsy2.
- [ ] No demo-mode output presented as model output anywhere (README/RESULTS/video).
- [ ] Optional Community Reach: public post/link of someone trying StrukKu or giving
      feedback (250 USDT award is separate from the top-3 places).

## Vivo's steps (account/identity — Muse cannot do these)

1. Create public GitHub repo, push this folder.
2. Register on DoraHacks for the VisionPsy hackathon; submit project with repo +
   video links before 2027-01-17 16:00 UTC.
3. (Optional) Post the demo publicly for Community Reach.

## Status log

- 2026-12-25: App built (zero-dep Node), 3 synthetic samples generated, validator +
  parser tested (12/12), demo mode verified. Model testing in progress separately;
  RESULTS.md + video wait on real runs. Nothing registered/submitted/posted/pushed.
