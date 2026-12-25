# 🧾 StrukKu — Indonesian receipt reader with VisionPsy2

**VisionPsy Hackathon (DoraHacks) · Track 01 Everyday apps · Tether QVAC VisionPsy2**

Photo of an Indonesian receipt (*struk*) or price label → **VisionPsy2 running locally**
extracts merchant, date, items, discount, tax and total as JSON → StrukKu
**deterministically validates the arithmetic** (qty × unit price, items sum vs subtotal,
subtotal − discount + tax vs total, cash − total vs change), flags mismatches and
model-uncertain fields → the user corrects fields (corrections are marked, never hidden)
→ export CSV for a spreadsheet / bookkeeping.

Who it's for: Indonesian households, warung owners and freelancers who photograph paper
receipts for expense tracking and currently retype them by hand. Receipts are private
financial data, so the model runs **on-device** — no photo ever leaves the machine.

![StrukKu UI in labelled demo mode: blurry sample, arithmetic mismatch flagged](demo-screenshot.png)

> **✅ Real-model verified 2026-12-25** — VisionPsy2-**490M**
> (`q4_k_m-imat` + Q8 mmproj) via llama.cpp b13708 `llama-server`
> (`--jinja --parallel 1 --image-max-tokens 512`, thinking off, temp 0),
> CPU-only on a 4-CPU / 7.8 GiB box, RSS ≈ 667 MiB. All 3 samples run
> through `POST /api/extract`: merchant/date/total 3/3, item fields 47/48
> (blurry sample read perfectly), cash/change wrong 3/3 — every error
> caught by the arithmetic validator, fixed with 2–3 human corrections.
> Latency 22–26 s cold / ~11 s prompt-cached per receipt. Full verbatim
> answers, flags and corrections: **[RESULTS.md](RESULTS.md)**.

## Why the validator matters

A sub-1B vision model *will* misread a digit on a blurry receipt. StrukKu's design rule:
**the model reads, arithmetic checks, the human decides.**

- Every line, the subtotal, the total and the change are cross-checked (tolerance Rp1).
- A misread like `2 × 8.000 ≠ 12.000` is flagged with the exact diff and likely cause.
- The prompt forces the model to list `uncertain_fields`; those are surfaced as chips.
- Suggested values are shown as suggestions only — nothing is silently auto-corrected.
- Original model answer, final result and every correction are kept separate
  (the UI can copy a ready-made `RESULTS.md` snippet with corrections marked).

## Run it (demo mode, 30 seconds)

Zero dependencies — Node ≥ 18 stdlib only. No `npm install`.

```bash
node server.js            # http://localhost:4178
node --test               # 19 tests: parser + validator + CSV + diff
```

Without a model server the app runs in a **clearly labelled DEMO mode**: the banner and
every API response say `mode:"demo"`, and the extractions are simulated sample data
(including one intentional misread on the blurry sample, so the flag-and-correct flow
can be seen). Demo output is never presented as VisionPsy2 output.

## Run it with real VisionPsy2 (llama.cpp)

1. Download the official GGUF pair (recommended `q4_k_m-imat` LM + Q8 mmproj, ~578 MB total):

   ```bash
   pip install -U huggingface_hub   # provides the `hf` CLI, if you don't have it
   hf download qvac/VisionPsy2-850M-GGUF \
     VisionPsy2-850M-q4_k_m-imat.gguf mmproj-VisionPsy2-850M-q8.gguf \
     --local-dir ./models
   ```

   Smaller/faster alternative: `qvac/VisionPsy2-490M-GGUF` with
   `VisionPsy2-490M-q4_k_m-imat.gguf` + `mmproj-VisionPsy2-490M-q8.gguf` (~358 MB).
   Model files are gitignored — never commit weights.

2. Build a recent llama.cpp with Qwen3.5 support (VisionPsy2 needs `--jinja` so the
   real chat template is used; the official repo
   [tether-ai-research/qvac-visionpsy2](https://github.com/tether-ai-research/qvac-visionpsy2)
   pins a known-good build in `llama-cpp-inference/scripts/build.sh`, `BACKEND=cpu` for CPU-only).

3. Start the model server (OpenAI-compatible), then StrukKu pointing at it.
   This is the exact configuration verified on 2026-12-25 (490M weights,
   official llama.cpp b13708 prebuilt, CPU-only; swap in the 850M files
   if you downloaded those):

   ```bash
   ./llama.cpp-bin/llama-server \
     -m models/VisionPsy2-490M-q4_k_m-imat.gguf \
     --mmproj models/mmproj-VisionPsy2-490M-q8.gguf \
     -c 2048 -ngl 0 -t 4 --jinja --parallel 1 \
     --image-min-tokens 64 --image-max-tokens 512 \
     --chat-template-kwargs '{"enable_thinking":false}' \
     --host 127.0.0.1 --port 18080

   VISIONPSY_ENDPOINT=http://127.0.0.1:18080 \
   VISIONPSY_MODEL=VisionPsy2-490M node server.js
   # expect ~22–26 s for the first receipt on a 4-CPU box, ~11 s after
   ```

   Env vars: `VISIONPSY_ENDPOINT` (base URL, with or without `/v1`),
   `VISIONPSY_MODEL` (default `VisionPsy2-850M`), `VISIONPSY_TIMEOUT_MS` (default 120000),
   `PORT` (default 4178). If the endpoint is set but unreachable, the API falls back to
   labelled demo mode and includes the model error — it never fakes a reading.

The request StrukKu sends: one user message with the image (base64 data URL) + a strict
JSON prompt (Indonesian rules: `72.500` = 72500, DD/MM/YYYY dates, crossed-out price =
old price, PROMO/HEMAT = discount, tax-included ⇒ `tax:null`, list `uncertain_fields`),
`temperature: 0`, and `chat_template_kwargs: {enable_thinking: false}` — non-thinking
mode, matching how VisionPsy2 was evaluated.

## Samples & results

Three synthetic receipts (no real personal data), generated reproducibly:

```bash
python3 samples/generate_samples.py   # needs Pillow; rewrites PNGs + expected.json
```

| Sample | Difficulty | Ground-truth total |
|---|---|---|
| `samples/1-clean.png` | straight, high contrast | Rp189.500 |
| `samples/2-blurry-rotated.png` | rotated −4°, gaussian blur, washed out | Rp72.000 |
| `samples/3-confusing-promo.png` | strikethrough old price, promo discount, "ANDA HEMAT" line, tax-included note | Rp102.900 |

Ground truth lives in `samples/expected.json`. See **[RESULTS.md](RESULTS.md)** for the
three required examples (image, expected, original model answer, final result,
corrections marked).

## API

| Endpoint | What |
|---|---|
| `GET /api/healthz` | `{ok, mode: "model"\|"demo", model, endpoint_configured}` |
| `GET /api/samples` | the 3 sample receipts |
| `POST /api/extract` `{image: dataURL, sampleId?}` | VisionPsy2 extraction + validation, or labelled demo fallback |
| `POST /api/validate` `{receipt, original?}` | arithmetic validation + correction diff |
| `POST /api/export.csv` `{receipt}` | CSV download (items + SUBTOTAL/DISCOUNT/TAX/TOTAL/CASH/CHANGE rows) |

## Layout

```
server.js                  stdlib HTTP server, model client, demo fallback
lib/validate.js            parser (ID numbers/dates, JSON extraction), validator, CSV, diff
public/index.html          upload/preview, correction UI, live validation, exports
samples/                   3 generated receipts + expected.json + generator script
test/                      node:test suite, 19 tests (unit + mock-model integration)
RESULTS.md                 3 examples for judging
PITCH.md · SUBMISSION.md · DEMO-VIDEO-SCRIPT.md
```

## Honest limitations

- VisionPsy2 is a sub-1B model: dense/long receipts, handwriting and very small print
  will produce errors — that is exactly what the validator + correction step is for.
  StrukKu is an assistant for expense entry, not an accounting authority.
- One receipt per photo; multi-receipt photos and non-IDR currencies are out of scope
  (currency field is carried through, amounts are treated as plain numbers).
- Demo mode is simulated data for trying the UI without the model; real results are
  only claimed in RESULTS.md from actual model runs.

## License

App code: MIT. VisionPsy2 weights: Apache-2.0 (Tether AI Research) — downloaded
separately, not redistributed here.
