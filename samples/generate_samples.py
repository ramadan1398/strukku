#!/usr/bin/env python3
"""Generate StrukKu's 3 sample receipts (synthetic, no real personal data).

  1-clean.png            straight, high contrast
  2-blurry-rotated.png   rotated -4 deg, gaussian blur, low contrast
  3-confusing-promo.png  strikethrough old prices, promo/discount lines,
                         "hemat" savings line that looks like a total

Ground truth + the clearly-labelled DEMO-mode extraction for each sample
are written to expected.json (single source of truth; server.js reads it).
Demo extractions are simulated: sample 2 intentionally contains one
misread unit price so the arithmetic validator + correction flow can be
demonstrated without the model. They are NOT VisionPsy2 output.

Requires: python3 + Pillow.  Run:  python3 samples/generate_samples.py
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_B = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
W = 640  # receipt width px; height grows with lines


def font(size, bold=False):
    try:
        return ImageFont.truetype(MONO_B if bold else MONO, size)
    except OSError:
        return ImageFont.load_default()


def rp(n):
    return f"{n:,}".replace(",", ".")


def receipt(lines, bg=(226, 222, 214)):
    """lines: list of (text, kind) kind in title|center|left|row|rule|small|strike"""
    lh, pad = 34, 36
    h = pad * 2 + lh * len(lines) + 10
    img = Image.new("RGB", (W + 80, h + 80), bg)
    d = ImageDraw.Draw(img)
    x0, y0, x1 = 40, 40, 40 + W
    d.rectangle([x0, y0, x1, y0 + h], fill=(252, 251, 246), outline=(180, 175, 165))
    y = y0 + pad
    for text, kind in lines:
        if kind == "rule":
            d.line([x0 + 28, y + 14, x1 - 28, y + 14], fill=(120, 118, 110), width=2)
        elif kind == "title":
            f = font(30, bold=True)
            d.text(((x0 + x1) / 2, y), text, font=f, fill=(25, 25, 25), anchor="ma")
        elif kind == "center":
            f = font(21)
            d.text(((x0 + x1) / 2, y), text, font=f, fill=(60, 60, 60), anchor="ma")
        elif kind == "small":
            f = font(18)
            d.text(((x0 + x1) / 2, y), text, font=f, fill=(110, 110, 110), anchor="ma")
        elif kind == "row":
            left, right = text
            f = font(22)
            d.text((x0 + 28, y), left, font=f, fill=(25, 25, 25))
            d.text((x1 - 28, y), right, font=f, fill=(25, 25, 25), anchor="ra")
        elif kind == "rowb":  # bold row (TOTAL)
            left, right = text
            f = font(25, bold=True)
            d.text((x0 + 28, y), left, font=f, fill=(10, 10, 10))
            d.text((x1 - 28, y), right, font=f, fill=(10, 10, 10), anchor="ra")
        elif kind == "strike":  # old price crossed out, promo price beside it
            left, old, new = text
            f = font(22)
            d.text((x0 + 28, y), left, font=f, fill=(25, 25, 25))
            d.text((x1 - 170, y), old, font=f, fill=(150, 60, 50), anchor="ra")
            tw = d.textlength(old, font=f)
            d.line([x1 - 170 - tw, y + 13, x1 - 170, y + 13], fill=(150, 60, 50), width=3)
            d.text((x1 - 28, y), new, font=font(22, bold=True), fill=(20, 110, 60), anchor="ra")
        else:  # left
            d.text((x0 + 28, y), text, font=font(22), fill=(25, 25, 25))
        y += lh
    return img


def item_lines(items):
    out = []
    for name, qty, unit in items:
        out.append((name, "left"))
        out.append(((f"  {qty} x {rp(unit)}", rp(qty * unit)), "row"))
    return out


SAMPLES = []

# --- 1: clean ---------------------------------------------------------------
items1 = [("Beras Premium 5kg", 1, 72500), ("Minyak Goreng 2L", 1, 42500),
          ("Telur Ayam 1kg", 2, 28500), ("Gula Pasir 1kg", 1, 17500)]
img1 = receipt(
    [("TOKO BERKAH JAYA", "title"), ("Jl. Merdeka No. 12, Yogyakarta", "center"),
     ("20/12/2026  09:41  Kasir: Ani", "center"), ("", "rule")]
    + item_lines(items1)
    + [("", "rule"), (("SUBTOTAL", rp(189500)), "row"), (("TOTAL", rp(189500)), "rowb"),
       (("TUNAI", rp(200000)), "row"), (("KEMBALI", rp(10500)), "row"),
       ("", "rule"), ("Terima kasih, sampai jumpa lagi!", "small")])
img1.save(HERE / "1-clean.png")

# --- 2: blurry + rotated ------------------------------------------------------
items2 = [("Kopi Tubruk", 2, 15000), ("Roti Bakar Coklat", 1, 18000),
          ("Air Mineral 600ml", 2, 6000), ("Pisang Goreng", 1, 12000)]
img2 = receipt(
    [("WARUNG KOPI SENJA", "title"), ("Jl. Kenanga 8, Bandung", "center"),
     ("21/12/2026  19:07", "center"), ("", "rule")]
    + item_lines(items2)
    + [("", "rule"), (("TOTAL", rp(72000)), "rowb"),
       (("TUNAI", rp(100000)), "row"), (("KEMBALI", rp(28000)), "row"),
       ("", "rule"), ("Matur nuwun!", "small")],
    bg=(205, 200, 192))
# wash out contrast, rotate, blur: a realistic bad phone photo
img2 = img2.point(lambda p: int(p * 0.82 + 42))
img2 = img2.rotate(-4, resample=Image.BICUBIC, expand=True, fillcolor=(205, 200, 192))
img2 = img2.filter(ImageFilter.GaussianBlur(radius=2.1))
img2.save(HERE / "2-blurry-rotated.png")

# --- 3: confusing promo -------------------------------------------------------
# Susu old price 24.000 struck through -> 21.500; promo discount 15.000 is a
# separate line; "ANDA HEMAT 15.000" repeats the discount and can be mistaken
# for a total; PPN line says tax already included (do not add it again).
img3 = receipt(
    [("MINIMARKET CERIA", "title"), ("Jl. Sudirman 45, Jakarta", "center"),
     ("22/12/2026  17:23  No. 004512", "center"), ("", "rule"),
     ("Shampoo 250ml", "left"), (("  1 x 38.900", "38.900"), "row"),
     ("Sabun Mandi", "left"), (("  3 x 6.500", "19.500"), "row"),
     ("Susu UHT Coklat 1L", "left"),
     (("  2 x", "24.000", "43.000"), "strike"),
     ("   harga promo 21.500/pcs", "left"),
     ("Roti Tawar", "left"), (("  1 x 16.500", "16.500"), "row"),
     ("", "rule"), (("SUBTOTAL", "117.900"), "row"),
     (("PROMO HEMAT", "-15.000"), "row"),
     ("PPN sudah termasuk harga", "small"),
     (("TOTAL BAYAR", "102.900"), "rowb"),
     (("TUNAI", "110.000"), "row"), (("KEMBALI", "7.100"), "row"),
     ("", "rule"), ("*** ANDA HEMAT Rp15.000 ***", "center"),
     ("Simpan struk untuk penukaran", "small")])
img3.save(HERE / "3-confusing-promo.png")


def truth(merchant, date, items, subtotal, discount, total, cash, change):
    return {"merchant": merchant, "date": date, "currency": "IDR",
            "items": [{"name": n, "qty": q, "unit_price": u, "line_total": q * u}
                      for n, q, u in items],
            "subtotal": subtotal, "discount": discount, "tax": None,
            "total": total, "cash": cash, "change": change, "uncertain_fields": []}


expected = {"samples": [
    {"id": "clean", "file": "1-clean.png",
     "title": "Clean receipt — Toko Berkah Jaya",
     "difficulty": "easy: straight, high contrast, no promo lines",
     "ground_truth": truth("TOKO BERKAH JAYA", "2026-12-20", items1, 189500, None, 189500, 200000, 10500),
     "demo_extraction": truth("TOKO BERKAH JAYA", "2026-12-20", items1, 189500, None, 189500, 200000, 10500),
     "demo_note": "Simulated demo extraction (not model output): reads everything correctly."},
    {"id": "blurry", "file": "2-blurry-rotated.png",
     "title": "Blurry + rotated receipt — Warung Kopi Senja",
     "difficulty": "hard: rotated -4 degrees, gaussian blur, washed-out contrast",
     "ground_truth": truth("WARUNG KOPI SENJA", "2026-12-21", items2, None, None, 72000, 100000, 28000),
     # simulated misread: Air Mineral unit price 6.000 read as 8.000 while the
     # line total 12.000 is read correctly -> 2 x 8.000 != 12.000, validator flags it
     "demo_extraction": {**truth("WARUNG KOPI SENJA", "2026-12-21", items2, None, None, 72000, 100000, 28000),
                         "items": [
                             {"name": "Kopi Tubruk", "qty": 2, "unit_price": 15000, "line_total": 30000},
                             {"name": "Roti Bakar Coklat", "qty": 1, "unit_price": 18000, "line_total": 18000},
                             {"name": "Air Mineral 600ml", "qty": 2, "unit_price": 8000, "line_total": 12000},
                             {"name": "Pisang Goreng", "qty": 1, "unit_price": 12000, "line_total": 12000}],
                         "uncertain_fields": ["items[2].unit_price"]},
     "demo_note": "Simulated demo extraction (not model output): blur causes one misread "
                  "(Air Mineral 6.000 -> 8.000); arithmetic validation must flag it."},
    {"id": "promo", "file": "3-confusing-promo.png",
     "title": "Confusing promo receipt — Minimarket Ceria",
     "difficulty": "confusing: strikethrough old price, promo discount line, "
                   "'ANDA HEMAT' savings line, tax-included note",
     "ground_truth": truth("MINIMARKET CERIA", "2026-12-22",
                           [("Shampoo 250ml", 1, 38900), ("Sabun Mandi", 3, 6500),
                            ("Susu UHT Coklat 1L", 2, 21500), ("Roti Tawar", 1, 16500)],
                           117900, 15000, 102900, 110000, 7100),
     "demo_extraction": {**truth("MINIMARKET CERIA", "2026-12-22",
                                 [("Shampoo 250ml", 1, 38900), ("Sabun Mandi", 3, 6500),
                                  ("Susu UHT Coklat 1L", 2, 21500), ("Roti Tawar", 1, 16500)],
                                 117900, 15000, 102900, 110000, 7100),
                         "uncertain_fields": ["discount"]},
     "demo_note": "Simulated demo extraction (not model output): promo handled, but the "
                  "discount field is marked uncertain for human verification."},
]}

(HERE / "expected.json").write_text(json.dumps(expected, indent=2, ensure_ascii=False) + "\n")
for s in expected["samples"]:
    gt = s["ground_truth"]
    assert sum(i["line_total"] for i in gt["items"]) == (gt["subtotal"] or gt["total"]), s["id"]
    assert (gt["subtotal"] or gt["total"]) - (gt["discount"] or 0) == gt["total"], s["id"]
    assert gt["cash"] - gt["total"] == gt["change"], s["id"]
    print("wrote", s["file"], "total", gt["total"])
print("wrote expected.json — all ground-truth arithmetic checks pass")
