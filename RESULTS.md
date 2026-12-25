# StrukKu — Results (Everyday apps: 3 examples)

> **Status: REAL VisionPsy2 runs, 2026-12-25 09:33–09:37 WIB (Asia/Jakarta).**
> Every "Original model answer" below is pasted verbatim from an actual
> VisionPsy2 run through StrukKu's `POST /api/extract` (`mode:"model"`,
> `simulated:false`). No demo-mode output is reported as a result.
> Corrections are marked ✏️ and were applied by a human against the receipt
> image / ground truth; the model never saw the ground truth.

**Setup (exact):**

- Model: `VisionPsy2-490M-q4_k_m-imat.gguf` (244,321,248 bytes) +
  `mmproj-VisionPsy2-490M-q8.gguf` (113,564,288 bytes), official
  `qvac/VisionPsy2-490M-GGUF` weights. Note: this is the **490M**, not the
  850M the README recommends — the 490M is what was on disk and tested.
- Runtime: official llama.cpp **b13708** `llama-server`, CPU-only:
  `-c 2048 -ngl 0 -t 4 --jinja --parallel 1 --image-min-tokens 64
  --image-max-tokens 512 --chat-template-kwargs '{"enable_thinking":false}'
  --host 127.0.0.1 --port 18080`
- App: `VISIONPSY_ENDPOINT=http://127.0.0.1:18080 VISIONPSY_MODEL=VisionPsy2-490M node server.js`
  (port 4178), temperature 0, strict-JSON Indonesian receipt prompt.
- Hardware: 4 CPU, 7.8 GiB RAM, no GPU; llama-server RSS ≈ 667 MiB during runs.
- Ground truth: synthetic receipts from `samples/generate_samples.py`,
  machine-readable in `samples/expected.json`.

**Two runs, honestly:** Run 1 returned **HTTP 502 on all three samples** —
the model's OCR content was good but its JSON was malformed (stray quote
after numbers like `"qty": 1"`, an extra `]` before the final `}`), and
StrukKu's parser rejected it. We then added a deterministic, string-aware
JSON repair in `lib/validate.js` (`repairJson`: fixes punctuation only,
never values; regression tests use the verbatim answers below) plus a
validator check for `cash < total`. Run 2 re-posted the same three images;
**the raw model answers were byte-identical to Run 1** (temperature 0) and
all three parsed and validated. Latency: Run 1 (cold prompt cache)
22.4 s / 25.5 s / 23.1 s; Run 2 (prompt cached, ~838 cached tokens)
11.9 s / 10.6 s / 10.6 s. A first scan on this loaded 4-CPU box is
~22–26 s at `--image-max-tokens 512`; repeats are ~11 s.

**Headline:** merchant, date, items and total were read almost perfectly —
even on the blurry/rotated sample (16/16 item fields). The systematic
failure is **cash/change**: wrong or missing on 3/3 samples. The validator
caught every one of those errors, plus the crossed-out promo price.

Field accuracy below counts 24 fields per receipt: merchant, date,
4 items × (name, qty, unit_price, line_total), subtotal, discount, tax,
total, cash, change.

---

## Example 1 — Clean receipt

![Clean receipt](samples/1-clean.png)

**Difficulty:** easy — straight, high contrast, no promo lines.

**Expected (ground truth):** TOKO BERKAH JAYA, 2026-12-20

| Item | Qty | Unit (Rp) | Line (Rp) |
|---|---:|---:|---:|
| Beras Premium 5kg | 1 | 72.500 | 72.500 |
| Minyak Goreng 2L | 1 | 42.500 | 42.500 |
| Telur Ayam 1kg | 2 | 28.500 | 57.000 |
| Gula Pasir 1kg | 1 | 17.500 | 17.500 |
| **Subtotal / Total** | | | **189.500** |
| Tunai / Kembali | | | 200.000 / 10.500 |

**Original model answer (verbatim, Run 1 = Run 2):**

```json
{"merchant": "TOKO BERKAH JAYA", "date": "20/12/2026 09:41", "currency": "IDR", "items": [{"name": "Beras Premium 5kg", "qty": 1", "unit_price": 72.500", "line_total": 72.500"}, {"name": "Minyak Goreng 2L", "qty": 1", "unit_price": 42.500", "line_total": 42.500"}, {"name": "Telur Ayam 1kg", "qty": 2", "unit_price": 28.500", "line_total": 57.000"}, {"name": "Gula Pasir 1kg", "qty": 1", "unit_price": 17.500", "line_total": 17.500"}], "subtotal": 189.500", "discount": 0", "total": 189.500", "cash": 10.500", "uncertain_fields": ["TUNAI", "KEMBALI"]]}
```

**Parsed result:** merchant/date/all 4 items/subtotal/total exactly right
(date normalised `20/12/2026 09:41` → `2026-12-20`, `"discount": 0"` →
`null`). But `cash: 10500` — that is the **change** amount — and `change`
is missing entirely. Accuracy **22/24 fields** (items 16/16).

**Validation:** `mismatch`, score 59. Flags:

- `Cash Rp10.500 is less than total Rp189.500 — impossible. The cash field likely holds the change (kembali) amount; check TUNAI vs KEMBALI lines.`
- `Model marked "TUNAI" as uncertain — please verify it against the photo.`
- `Model marked "KEMBALI" as uncertain — please verify it against the photo.`

(The uncertain markers were apt here — exactly the fields it got wrong —
though they are receipt labels, not schema field names.)

**Final result (after correction):** identical to ground truth;
validation `ok`, score 100.

**Corrections marked:**

- ✏️ `cash`: 10500 → 200000
- ✏️ `change`: null → 10500

**Latency:** 22.4 s cold / 11.9 s prompt-cached (`latency_ms: 11894`).

---

## Example 2 — Blurry + rotated receipt (difficult case)

![Blurry rotated receipt](samples/2-blurry-rotated.png)

**Difficulty:** hard — rotated −4°, gaussian blur, washed-out contrast,
like a bad phone photo in a dim warung.

**Expected (ground truth):** WARUNG KOPI SENJA, 2026-12-21

| Item | Qty | Unit (Rp) | Line (Rp) |
|---|---:|---:|---:|
| Kopi Tubruk | 2 | 15.000 | 30.000 |
| Roti Bakar Coklat | 1 | 18.000 | 18.000 |
| Air Mineral 600ml | 2 | 6.000 | 12.000 |
| Pisang Goreng | 1 | 12.000 | 12.000 |
| **Total** | | | **72.000** |
| Tunai / Kembali | | | 100.000 / 28.000 |

**Original model answer (verbatim, Run 1 = Run 2):**

```json
{"merchant": "WARUNG KOPI SENJA", "date": "21/12/2026 19:07", "currency": "IDR", "items": [{"name": "Kopi Tubruk", "qty": 2", "unit_price": "15.000", "line_total": "30.000"}, {"name": "Roti Bakar Coklat", "qty": 1", "unit_price": "18.000", "line_total": "18.000"}, {"name": "Air Mineral 600ml", "qty": 2", "unit_price": "6.000", "line_total": "12.000"}, {"name": "Pisang Goreng", "qty": 1", "unit_price": "12.000", "line_total": "12.000"}], "subtotal": "72.000", "discount": "0", "total": "72.000", "cash": "72.500", "change": "0", "uncertain_fields": ["items[2].unit_price", "total", "date"]]}
```

**Parsed result:** surprisingly, **every item field is correct despite the
blur** (16/16) — no digit misread at all. Merchant, date and total also
correct. The failures are again at the bottom of the receipt:
`cash: 72500` (expected 100000 — 72.500 appears nowhere on the receipt;
possibly a blend of total 72.000 with something) and `change: 0`
(expected 28000). It also filled `subtotal: 72000` although the receipt
has no subtotal line (consistent with the items sum, so harmless).
Accuracy **21/24 strict** (22/24 ignoring the extra-but-consistent
subtotal).

**Validation:** `mismatch`, score 51. Flags:

- `Cash Rp72.500 − total Rp72.000 = Rp500, but change reads Rp0.`
- `Model marked "items[2].unit_price" as uncertain …` (it was actually correct)
- `Model marked "total" as uncertain …` (correct)
- `Model marked "date" as uncertain …` (correct)

So on this sample the model's uncertainty markers were false alarms,
while the genuinely wrong cash/change carried no marker — the arithmetic
check, not the model's self-report, caught the error.

**Final result (after correction):** ground truth, keeping the model's
consistent `subtotal: 72000`; validation `ok`, score 100.

**Corrections marked:**

- ✏️ `cash`: 72500 → 100000
- ✏️ `change`: 0 → 28000

**Latency:** 25.5 s cold / 10.6 s prompt-cached (`latency_ms: 10579`).

---

## Example 3 — Confusing promo receipt (difficult case)

![Confusing promo receipt](samples/3-confusing-promo.png)

**Difficulty:** confusing — Susu UHT old price Rp24.000 crossed out, promo
price Rp21.500/pcs; a separate `PROMO HEMAT -15.000` discount line;
`ANDA HEMAT Rp15.000` repeats the discount; `PPN sudah termasuk harga`
(tax already included).

**Expected (ground truth):** MINIMARKET CERIA, 2026-12-22

| Item | Qty | Unit (Rp) | Line (Rp) |
|---|---:|---:|---:|
| Shampoo 250ml | 1 | 38.900 | 38.900 |
| Sabun Mandi | 3 | 6.500 | 19.500 |
| Susu UHT Coklat 1L | 2 | 21.500 | 43.000 |
| Roti Tawar | 1 | 16.500 | 16.500 |
| **Subtotal** | | | **117.900** |
| Promo discount | | | −15.000 |
| **Total bayar** | | | **102.900** |
| Tunai / Kembali | | | 110.000 / 7.100 |

**Original model answer (verbatim, Run 1 = Run 2):**

```json
{"merchant": "MINIMARKET CERIA", "date": "22/12/2026 17:23", "currency": "IDR", "items": [{"name": "Shampoo 250ml", "qty": 1", "unit_price": "38.900", "line_total": "38.900"}, {"name": "Sabun Mandi", "qty": 3", "unit_price": "6.500", "line_total": "19.500"}, {"name": "Susu UHT Coklat 1L", "qty": 2", "unit_price": "24.000", "line_total": "43.000"}, {"name": "Roti Tawar", "qty": 1", "unit_price": "16.500", "line_total": "16.500"}], "subtotal": "117.900", "discount": "-15.000", "tax": "0", "total": "102.900", "cash": "7.100", "uncertain_fields": ["ans"]]}
```

**Parsed result:** the promo traps were mostly handled — subtotal 117900,
discount 15000 (sign normalised), tax `null` (not double-counted), total
102900, and the savings line was **not** mistaken for the total. Two
failures: (1) Susu UHT `unit_price: 24000` — it took the **crossed-out
old price** instead of the promo 21500, while keeping the correct line
total 43000; (2) `cash: 7100` is again the **change**, with `change`
missing. `uncertain_fields: ["ans"]` is meaningless. Accuracy **21/24**
(items 15/16).

**Validation:** `mismatch`, score 42. Flags:

- `"Susu UHT Coklat 1L": 2 × Rp24.000 = Rp48.000, but line total reads Rp43.000 (diff Rp-5.000). One of qty / unit price / line total was misread.`
- `Cash Rp7.100 is less than total Rp102.900 — impossible. The cash field likely holds the change (kembali) amount; check TUNAI vs KEMBALI lines.`
- `Model marked "ans" as uncertain — please verify it against the photo.`

Subtotal, discount and total checks all passed (`Total matches
subtotal − discount`).

**Final result (after correction):** identical to ground truth;
validation `ok`, score 100.

**Corrections marked:**

- ✏️ `items[2].unit_price`: 24000 → 21500
- ✏️ `cash`: 7100 → 110000
- ✏️ `change`: null → 7100

**Latency:** 23.1 s cold / 10.6 s prompt-cached (`latency_ms: 10622`).

---

## Tricky-case analysis

- **The blurry sample was not the hard part.** VisionPsy2-490M read all
  16 item fields correctly through −4° rotation + blur + washed-out
  contrast at `--image-max-tokens 512`. Caveat: these are clean synthetic
  receipts; real thermal-paper photos (glare, fade, skew, handwriting)
  are untested and will be worse.
- **Cash/change is the systematic failure (0/3 correct pairs).** Twice
  the model put the change (kembali) amount into `cash` and omitted
  `change`; once it invented cash 72.500 / change 0. It reads the
  TUNAI/KEMBALI lines' amounts but maps them to the schema badly.
  Deterministic validation caught all three (`cash < total`, or
  `cash − total ≠ change`).
- **Crossed-out price:** the model preferred the struck-through 24.000
  over the promo 21.500 despite the prompt rule, but kept the correct
  line total — so line arithmetic (`2 × 24.000 ≠ 43.000`) exposes it and
  even implies the fix (43.000 / 2 = 21.500).
- **JSON syntax, not OCR, broke Run 1.** Stray quotes after numbers,
  amounts as strings with thousand separators, an extra `]`, missing
  keys (`tax`/`change`), `"discount": "0"`, negative discount, dates
  left as `DD/MM/YYYY HH:MM`, and free-form `uncertain_fields`
  (`"TUNAI"`, `"ans"`). A sub-1B model cannot be trusted to emit strict
  JSON unaided; the tolerant parser + normaliser is load-bearing.
- **Self-reported uncertainty is unreliable:** apt on Example 1, false
  alarms on Example 2, garbage on Example 3. Treat it as a hint only;
  arithmetic validation is the real safety net.

## What Research should improve next

1. **Prompt/schema for cash/change:** explicitly map `TUNAI → cash`,
   `KEMBALI/KEMBALIAN → change`, require both keys always present
   (null if absent), and state cash ≥ total. This is the #1 error class.
2. **Constrained decoding:** use llama.cpp JSON-schema/grammar sampling
   so syntax errors (stray quotes, extra brackets, missing keys) become
   impossible instead of repaired after the fact.
3. **Crossed-out prices:** stronger prompt example (old price struck
   through → use the un-struck price), and/or a validator suggestion
   `line_total / qty` when line arithmetic mismatches.
4. **Compare 850M vs 490M** and `--image-max-tokens 256/512/1024` on the
   same samples for accuracy/latency; test real phone photos of thermal
   receipts, longer item lists, and handwriting before claiming more.
5. **Uncertain fields:** constrain to schema field names; ignore or
   remap label-style entries (`TUNAI` → `cash`) and junk (`ans`).
6. **Latency:** ~22–26 s cold on this 4-CPU box is slow for UX; try
   256 image tokens (earlier test: ~12 s, no quality loss on a clean
   receipt), downscale photos before sending, keep the server warm.

## Summary table

| Example | Model exact? | Field accuracy | Fields corrected | Validator caught the error? | Latency (cold / cached) |
|---|---|---|---|---|---|
| 1 clean | No — cash/change swapped | 22/24 | 2 | Yes (`cash < total`) | 22.4 s / 11.9 s |
| 2 blurry/rotated | No — cash/change wrong, items perfect | 21/24 (22/24 material) | 2 | Yes (`cash − total ≠ change`) | 25.5 s / 10.6 s |
| 3 confusing promo | No — crossed-out price + cash/change | 21/24 | 3 | Yes (line arithmetic + `cash < total`) | 23.1 s / 10.6 s |

Totals, merchant and date: **3/3 correct**. Item fields: **47/48**.
Cash/change pair: **0/3** — every error flagged by validation, every
final result `ok` (score 100) after 2–3 human corrections instead of
retyping the receipt.

## Demo-mode note (not a result)

Without the model server, StrukKu's labelled demo mode simulates
extractions for these samples — including an intentional misread on
Example 2 (Air Mineral unit price 6.000 → 8.000, so `2 × 8.000 ≠ 12.000`)
to demonstrate flag-and-correct. That simulation is **not** VisionPsy2
output and is not reported as a result above; the real model actually
read that field correctly.
