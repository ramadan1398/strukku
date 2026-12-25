# StrukKu — pitch

**One line:** Photograph an Indonesian receipt; VisionPsy2 reads it locally, StrukKu
proves the arithmetic, you fix only what's flagged, and your expenses land in a CSV.

## Problem

Millions of Indonesians track household, warung and freelance expenses from paper
receipts. Retyping them is slow; cloud OCR means uploading private financial photos
to someone else's server, usually with an account and a subscription. Generic OCR
also doesn't understand Indonesian receipt conventions: `72.500` means seventy-two
thousand five hundred, dates are DD/MM/YYYY, a crossed-out price is the *old* price,
and "ANDA HEMAT Rp15.000" is a savings line, not a total.

## Solution

- **VisionPsy2 (850M, GGUF, llama.cpp) runs on the user's own machine** — private by
  architecture, free per receipt, works offline. A strict JSON prompt encodes the
  Indonesian conventions above and forces the model to declare `uncertain_fields`.
- **Deterministic arithmetic validation** is the trust layer: qty × unit price per
  line, items sum vs subtotal, subtotal − discount + tax vs total, cash − total vs
  change. A sub-1B model *will* misread a blurry digit; StrukKu catches it, shows
  the exact diff, and points at the field to fix.
- **Human correction is first-class**: every field is editable, corrections are
  highlighted and recorded (original answer vs final result, diff marked), then
  one click exports CSV/JSON for Sheets/Excel/bookkeeping.

Design rule: **the model reads, arithmetic checks, the human decides.** Nothing is
silently auto-corrected; suggested values are labelled as suggestions. If the model
server is unavailable, the app says so and switches to a clearly labelled demo mode
instead of faking a reading.

## Why VisionPsy2 fits

Receipts are exactly its home turf — document understanding/OCR in a sub-1B model
that runs on a laptop or phone-class hardware. StrukKu shows the model doing the
perception it's good at, wrapped in the deterministic guardrails a real everyday
app needs before a user trusts it with money.

## Demo flow (≤2 min, see DEMO-VIDEO-SCRIPT.md)

1. Clean receipt → exact extraction, validation ✅, CSV export.
2. Blurry/rotated receipt → model misreads a price → validator flags
   `2 × 8.000 ≠ 12.000` → one-field correction → ✅.
3. Confusing promo receipt → strikethrough price + discount + "ANDA HEMAT" handled,
   subtotal − discount = total verified.

## Honest limits

Dense receipts, handwriting and tiny print will still error — the validator and
correction step exist for that. One receipt per photo; IDR-first. Demo mode without
the model is simulated and labelled as such everywhere.
