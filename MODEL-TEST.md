# VisionPsy2 feasibility test — this CPU machine

Date: 2026-12-25 (Asia/Jakarta). Machine: 4 CPU, 7.8 GiB RAM total, only
~600–625 MiB "available" at test start (box already loaded), 1 GiB swap,
no GPU, gcc 13.3 / cmake 3.28 present but not needed.

## Verdict: FEASIBLE ✅

VisionPsy2-490M GGUF runs on this box via official llama.cpp, CPU-only,
no OOM, peak RSS ~650–750 MiB. A full receipt extraction takes
**~12 s/image** with tuned settings (`--image-max-tokens 256`) or
~25 s with `--image-max-tokens 1024`. OCR quality on a clean synthetic
receipt was essentially perfect. Good enough for an async
scan-a-receipt demo; not real-time video.

## Sources vetted (official only)

- Weights: `qvac/VisionPsy2-490M-GGUF` on Hugging Face (author `qvac`,
  license `apache-2.0`, arch `qwen35` + `qwen3vl_merger` mmproj,
  base `qvac/VisionPsy2-490M`). README instructs: needs a llama.cpp build
  with Qwen3.5 support, `--jinja` for `llama-mtmd-cli`, and
  `--chat-template-kwargs '{"enable_thinking":false}'` for `llama-server`.
- Runtime: official `ggml-org/llama.cpp` prebuilt release **b13708**
  (2026-12-25), asset `llama-b13708-bin-ubuntu-x64.tar.gz` (24.8 MB).
  Binary reports `version: 1.2.0-dev (build 13708, commit 237d04487)`.
  No source build needed. (Note: GitHub `/releases/latest` returned a
  `v1.2.0` tag with no binaries; the `bNNNNN` tags carry the assets.)

Downloaded to `models/` (gitignored via `.gitignore`: `models/`,
`llama.cpp-bin/`, `*.gguf`). Sizes match the HF API exactly:

| File | Bytes | SHA-256 |
|---|---|---|
| `VisionPsy2-490M-q4_k_m-imat.gguf` | 244,321,248 | `4a4e4740e1867d54acaa0d1a2eb189c08e30e1a63a29ee93cd4e0da9116595be` |
| `mmproj-VisionPsy2-490M-q8.gguf` | 113,564,288 | `fc5ef34ef2f6d5f87aa6876f678db20d1c49c2eaa3cd59a9e860309a4870a622` |

## Exact commands that worked

```bash
cd ~/workspace/hackathons/visionpsy
mkdir -p models llama.cpp-bin
printf 'models/\nllama.cpp-bin/\n*.gguf\n' > .gitignore

curl -L --fail -o llama.cpp-bin/llama-b13708-bin-ubuntu-x64.tar.gz \
  https://github.com/ggml-org/llama.cpp/releases/download/b13708/llama-b13708-bin-ubuntu-x64.tar.gz
tar xzf llama.cpp-bin/llama-b13708-bin-ubuntu-x64.tar.gz -C llama.cpp-bin --strip-components=1

curl -L --fail -o models/VisionPsy2-490M-q4_k_m-imat.gguf \
  https://huggingface.co/qvac/VisionPsy2-490M-GGUF/resolve/main/VisionPsy2-490M-q4_k_m-imat.gguf
curl -L --fail -o models/mmproj-VisionPsy2-490M-q8.gguf \
  https://huggingface.co/qvac/VisionPsy2-490M-GGUF/resolve/main/mmproj-VisionPsy2-490M-q8.gguf

python3 make_test_image.py   # Pillow receipt PNG, 720x900 (test-receipt.png)

# One image+question inference (recommended settings):
./llama.cpp-bin/llama-mtmd-cli \
  -m models/VisionPsy2-490M-q4_k_m-imat.gguf \
  --mmproj models/mmproj-VisionPsy2-490M-q8.gguf \
  --image test-receipt.png \
  -p "Read this receipt carefully. What is the shop name? List each item with its price. What is the total and the change (kembalian)?" \
  -n 256 -c 2048 --temp 0 --jinja -ngl 0 -t 4 \
  --image-min-tokens 64 --image-max-tokens 256
```

Server mode (OpenAI-compatible, also verified):

```bash
./llama.cpp-bin/llama-server \
  -m models/VisionPsy2-490M-q4_k_m-imat.gguf \
  --mmproj models/mmproj-VisionPsy2-490M-q8.gguf \
  -c 2048 -ngl 0 -t 4 --jinja \
  --image-min-tokens 64 --image-max-tokens 1024 \
  --chat-template-kwargs '{"enable_thinking":false}' \
  --port 18080 --host 127.0.0.1
# POST /v1/chat/completions with a base64 data-URL image part
```

Deliberate deviations from the HF README example: `-c 2048` instead of
`-c 131072` (huge context is pointless/risky on this RAM-tight box) and
capped `--image-max-tokens` (README: 16384) — image tokens dominate
latency, see below.

## Measurements

Test image: synthetic Indonesian receipt "WARUNG KOPI SENJA", 4 items
(Rp 30.000 / 25.000 / 10.000 / 15.000), TOTAL Rp 80.000, Tunai
Rp 100.000, Kembalian Rp 20.000. Prompt as above, `--temp 0`.
RSS polled from `/proc` + child `ru_maxrss` (no GNU `time` on box).

| Run | image-max-tokens | Wall | Vision encoding | Peak RSS | Output |
|---|---|---|---|---|---|
| 1 (cold) | 1024 | 29.9 s | 12.81 s | 654 MiB | correct (see below) |
| 2 (warm) | 1024 | 25.5 s | 13.20 s | 748 MiB | identical to run 1 |
| 3 | 256 | **11.7 s** | 3.54 s | 695 MiB | correct + address line |
| 4 | 512 | 17.8 s | 8.21 s | 742 MiB | correct |

- **Load time:** process start → vision encoding begins: 1.1–2.7 s.
  `llama-server` answered `/health` 2.06 s after launch (warm page cache).
- **Server request** (max-tokens 1024, "What is the total? Just the
  amount."): 15.8 s total; prompt 644 tokens at 42.0 tok/s prompt-eval,
  generation 20.6 tok/s; answer exactly `Rp 80.000`. Server RSS 707 MiB
  idle → 819 MiB after request (default 4 slots; `--parallel 1` should
  trim this — untested).
- **RAM caveat:** with only ~613 MiB available before run 1, the process
  (654 MiB peak) pushed other stuff out — swap use rose 252 → 487 MiB —
  but no OOM and the box stayed responsive. On an unloaded machine or a
  phone with ≥2 GB free this is comfortable; budget ~0.8 GB RSS.

## Output quality

Run 3 output (verbatim):

```
Warung Kopi Senja
Jl. Merdeka No. 17, Jakarta
Kopi Tubruk: Rp 30.000
Nasi Ayam Geprek: Rp 25.000
Es Teh Manis: Rp 10.000
Pisang Goreng: Rp 15.000
TOTAL: Rp 80.000
Tunai: Rp 100.000
Kembalian: Rp 20.000
Change: Rp 80.000
```

- ✅ Shop name, all 4 items + prices, total, cash, change: all correct.
- ⚠️ One spurious extra line in every run: `Change: Rp 80.000` (wrong —
  it duplicates the total after correctly stating Kembalian Rp 20.000).
  Parse defensively / ask for strict JSON and validate arithmetic.
- ⚠️ Quantities (`x2`, `x1`) were dropped. Ask for them explicitly if needed.
- Caveat: this is one clean, high-contrast synthetic image. Real photos
  (skew, glare, thermal-paper fade, handwriting) are untested and will be worse.

## Recommendations for the hackathon build

1. Use `llama-server` kept warm (load once, ~2 s), `--parallel 1`,
   `-c 2048`, `--temp 0`, `--jinja`,
   `--chat-template-kwargs '{"enable_thinking":false}'`.
2. `--image-max-tokens 256` for receipts/documents like this one
   (3.5 s encoding vs 13 s, no quality loss here); step up to 512 only
   for dense/small text. Note llama.cpp warns Qwen-VL wants ≥1024 image
   tokens for *grounding* tasks — not needed for OCR/extraction.
3. Expect ~12 s per image end-to-end on this 4-CPU box at 256 tokens;
   show a progress state in the UI. Downscaling photos before sending
   should help further (untested).
4. Validate extracted numbers in code (items sum = total, cash − total
   = change) — the model can emit a confident wrong extra field.
5. Do not commit `models/` or `llama.cpp-bin/` (already gitignored);
   ship a download script pointing at the official HF repo + ggml-org
   release instead.

Artifacts in this folder: `make_test_image.py`, `test-receipt.png`,
`run_test.py`, `server_test.py`, `run1-cold.log`, `run2-warm.log`,
`run3-max256.log`, `run4-max512.log`, `server.log`.
Nothing was registered, submitted, posted, or pushed.
