# Draws the sign on the glass front (src/img/sign-zaitoon.png) and the three boards above the doors (src/img/sign-doors.png).
# Traced from the photo of the front. When Saylani IT has the original logo file, replace sign-zaitoon.png by it (same proportions: 1400 x 376).
# Usage:  python make-sign.py
import os, re
from PIL import Image, ImageDraw, ImageFont, ImageChops

HERE = os.path.dirname(os.path.abspath(__file__)); IMG = os.path.join(HERE, 'src', 'img')
X0, X1, Y0, Y1 = -.727, -.095, .430, .600              # the part of the front it covers (measured, building width = 1.49)
W, H, SS = 1400, 376, 4
RED, WHITE = (238, 104, 111), (247, 250, 252)
GLYPH = {
    'Z': 'M4 0H84V26L38 76H86V100H0V74L46 24H4Z', 'A': 'M28 0H60L88 100H61L56 81H32L27 100H0ZM38 60H50L44 30Z',
    'I': 'M4 0H76V23H53V77H76V100H4V77H27V23H4Z', 'T': 'M0 0H82V24H54V100H28V24H0Z', 'O': 'M20 0H64L84 20V80L64 100H20L0 80V20ZM27 24V76H57V24Z',
    'N': 'M0 0H28L56 52V0H82V100H55L26 47V100H0Z', 'S': 'M18 0H80V23H30V38H66L84 55V82L66 100H4V77H57V61H18L0 45V18Z',
    'H': 'M0 0H27V37H57V0H84V100H57V61H27V100H0Z', 'R': 'M0 0H64L82 18V48L68 62L86 100H57L43 66H27V100H0ZM27 23V44H55V23Z',
    'F': 'M0 0H78V24H27V40H70V63H27V100H0Z', 'P': 'M0 0H64L82 18V52L64 70H27V100H0ZM27 23V47H55V23Z', 'K': 'M0 0H27V38L54 0H85L52 47L88 100H57L27 57V100H0Z'}

def loops(d):
    out, p = [], [0, 0]
    for c, a in re.findall(r'([MLHVZ])([^MLHVZ]*)', d):
        v = [float(x) for x in re.findall(r'-?[\d.]+', a)]
        if c == 'M': p = v; out.append([tuple(p)])
        elif c == 'H': p = [v[0], p[1]]; out[-1].append(tuple(p))
        elif c == 'V': p = [p[0], v[0]]; out[-1].append(tuple(p))
        elif c == 'L':
            for i in range(0, len(v), 2): p = v[i:i + 2]; out[-1].append(tuple(p))
    return out

mask = {RED: Image.new('L', (W * SS, H * SS)), WHITE: Image.new('L', (W * SS, H * SS))}
def px(x, y): return ((x - X0) / (X1 - X0) * W * SS, (Y1 - y) / (Y1 - Y0) * H * SS)
def shape(ls, to, colour):                             # outer edge first, then the holes
    d = ImageDraw.Draw(mask[colour])
    for i, l in enumerate(ls): d.polygon([px(*to(*p)) for p in l], fill=0 if i else 255)

for poly in ([(8, 110), (103, 0), (318, 0), (318, 228), (400, 228), (308, 342), (213, 342), (213, 110)], [(0, 133), (98, 133), (98, 240), (203, 240), (203, 345), (0, 345)]):
    shape([poly], lambda x, y: (-.727 + x / 400 * .197, .595 - y / 345 * .160), RED)
for text, x0, x1, y0, y1 in (('ZAITOON', -.485, -.205, .5495, .590), ('ASHRAF', -.485, -.240, .4925, .533), ('IT PARK', -.485, -.244, .4355, .476)):
    x, places = 0, []
    for c in text:
        if c == ' ': x += 34; continue
        ls = loops(GLYPH[c]); places.append((x, ls)); x += max(p[0] for p in ls[0]) + 13
    k = (x1 - x0) / (x - 13)
    for gx, ls in places: shape(ls, lambda a, b: (x0 + (gx + a) * k, y1 - b / 100 * (y1 - y0)), WHITE)
d = ImageDraw.Draw(mask[WHITE])
for text, x, base, size in (('by', -.228, .4835, .0365), ('Saylani', -.228, .4405, .0365)):
    f = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', int(size / (Y1 - Y0) * H * SS))
    a, b = px(x, base); d.text((a, b), text, font=f, fill=255, anchor='ls', stroke_width=SS)
out = Image.new('RGBA', (W, H), (255, 255, 255, 0))
for colour, m in mask.items(): out.paste(Image.new('RGBA', (W, H), colour + (255,)), (0, 0), m.resize((W, H), Image.LANCZOS))
out.save(os.path.join(IMG, 'sign-zaitoon.png'), optimize=True)

# boards above the doors: white serif capitals, transparent around them; three rows of 80
D = Image.new('RGBA', (600 * SS, 240 * SS), (232, 229, 222, 0)); al = Image.new('L', D.size); d = ImageDraw.Draw(al)
f = ImageFont.truetype('C:/Windows/Fonts/georgia.ttf', 37 * SS)
for row, (text, width) in enumerate((('ZAITOON ASHRAF MASJID', 600), ('SAYLANI TRANSACTIONS', 520), ('IT PARK', 536))):
    gap = 2.2 * SS; w = sum(d.textlength(c, font=f) + gap for c in text) - gap; k = min(1, (width - 40) * SS / w)
    g = f if k == 1 else ImageFont.truetype('C:/Windows/Fonts/georgia.ttf', int(37 * SS * k)); w = sum(d.textlength(c, font=g) + gap * k for c in text) - gap * k
    x = (width * SS - w) / 2
    for c in text: d.text((x, (row * 80 + 41) * SS), c, font=g, fill=255, anchor='lm'); x += d.textlength(c, font=g) + gap * k
D.putalpha(al); D.resize((600, 240), Image.LANCZOS).save(os.path.join(IMG, 'sign-doors.png'), optimize=True)
print('sign-zaitoon.png and sign-doors.png made')
