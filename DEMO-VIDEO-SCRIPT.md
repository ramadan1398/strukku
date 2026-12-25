# StrukKu — demo video script (≤ 2:00)

Record **after** real VisionPsy2 runs work end-to-end. Screen-record the browser
(localhost) with the llama-server terminal briefly visible to prove local inference.
Narration: Indonesian with English subtitles (or English VO — pick one, keep captions).
Total target ≈ 1:45. Do not show demo mode as if it were the model.

| Time | Screen | Narration (ID) / caption (EN) |
|---|---|---|
| 0:00–0:10 | Title card: 🧾 StrukKu + a paper receipt photo | "Struk kertas masih harus diketik ulang satu-satu. StrukKu membacanya pakai VisionPsy2 — lokal, tanpa cloud." *(Paper receipts still get retyped by hand. StrukKu reads them with VisionPsy2 — locally, no cloud.)* |
| 0:10–0:20 | Terminal: `llama-server … --jinja` running; banner "MODE MODEL" in UI | "Modelnya jalan di mesin ini lewat llama.cpp. Foto tidak ke mana-mana." *(The model runs on this machine via llama.cpp. The photo goes nowhere.)* |
| 0:20–0:45 | Sample 1 clean → Extract → items/total filled → validation ✅ → Export CSV, open CSV briefly | "Struk bersih: item, total, tanggal terbaca, hitungannya cocok, langsung jadi CSV." *(Clean receipt: items, total, date extracted, arithmetic checks out, straight to CSV.)* |
| 0:45–1:15 | Sample 2 blurry/rotated → Extract → ❌ mismatch flag zoomed → correct the one flagged field → ✅ | "Yang buram dan miring? Model bisa salah baca satu angka — tapi pemeriksa hitungan menangkapnya: dua kali delapan ribu tidak sama dengan dua belas ribu. Betulkan satu kolom, selesai." *(Blurry and tilted? The model may misread a digit — but the arithmetic checker catches it. Fix one field, done.)* — use the *actual* misread from the real run; if the model reads it perfectly, say so and show the uncertain-field chip instead. Never stage a fake error. |
| 1:15–1:35 | Sample 3 promo → Extract → strikethrough price ignored, discount applied, subtotal − discount = total ✅ | "Harga coret, promo, tulisan 'Anda hemat' — yang dipakai harga promo, diskonnya terpisah, totalnya terbukti." *(Crossed-out price, promo, 'you saved' line — promo price used, discount separate, total proven.)* |
| 1:35–1:45 | RESULTS.md snippet copy + repo/README | "Jawaban asli model, hasil akhir, dan koreksi semuanya tercatat. StrukKu: model membaca, hitungan memeriksa, manusia memutuskan." *(Original answer, final result and corrections are all recorded. The model reads, arithmetic checks, the human decides.)* |

## Recording checklist

- [ ] Real model mode (green banner visible), not demo mode.
- [ ] Pre-warm the model (first inference is slowest); keep cuts honest — no sped-up
      footage presented as real-time; a "cut" is fine, say nothing misleading.
- [ ] Captions burned in or uploaded; video playable without login (YouTube unlisted
      or equivalent), ≤ 2:00.
- [ ] Show CSV file opening in a spreadsheet for 2 seconds.
- [ ] End card: repo URL + "VisionPsy Hackathon · Everyday apps".
