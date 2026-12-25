from PIL import Image, ImageDraw, ImageFont

W, H = 720, 900
img = Image.new("RGB", (W, H), "white")
d = ImageDraw.Draw(img)
bold = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 40)
mono = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 30)
monob = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", 32)

d.text((W//2, 50), "WARUNG KOPI SENJA", font=bold, fill="black", anchor="ma")
d.text((W//2, 110), "Jl. Merdeka No. 17, Jakarta", font=mono, fill="black", anchor="ma")
d.line([(40, 170), (W-40, 170)], fill="black", width=3)
lines = [
    ("Kopi Tubruk      x2", "Rp 30.000"),
    ("Nasi Ayam Geprek x1", "Rp 25.000"),
    ("Es Teh Manis     x2", "Rp 10.000"),
    ("Pisang Goreng    x1", "Rp 15.000"),
]
y = 210
for name, price in lines:
    d.text((50, y), name, font=mono, fill="black")
    d.text((W-50, y), price, font=mono, fill="black", anchor="ra")
    y += 60
d.line([(40, y+10), (W-40, y+10)], fill="black", width=3)
y += 50
d.text((50, y), "TOTAL", font=monob, fill="black")
d.text((W-50, y), "Rp 80.000", font=monob, fill="black", anchor="ra")
y += 70
d.text((50, y), "Tunai", font=mono, fill="black")
d.text((W-50, y), "Rp 100.000", font=mono, fill="black", anchor="ra")
y += 60
d.text((50, y), "Kembalian", font=mono, fill="black")
d.text((W-50, y), "Rp 20.000", font=mono, fill="black", anchor="ra")
y += 110
d.text((W//2, y), "Terima kasih!", font=mono, fill="black", anchor="ma")
d.text((W//2, y+55), "25-12-2026  09:30", font=mono, fill="black", anchor="ma")
img.save("test-receipt.png")
print("saved test-receipt.png", img.size)
