# Draws the sign on the glass front of the 3D building (src/img/sign-zaitoon.png): the red mark and the name in white.
# Traced from the picture of the building that Saylani IT gave. When the original logo file is there, replace sign-zaitoon.png by it (same proportions: 1400 x 504).
# Usage:  python make-sign.py
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__)); IMG = os.path.join(HERE, 'src', 'img')
X0, X1, Y0, Y1 = -3.92, 1.58, 5.29, 7.27               # the part of the front it covers, in the units of building.js
W, H, SS = 1400, 504, 4
RED, WHITE = (250, 6, 8), (250, 252, 255)
MARK = [[(-3.86, 6.73), (-3.28, 7.215), (-2.00, 7.215), (-2.00, 5.955), (-1.70, 5.955), (-2.655, 5.335), (-2.655, 6.73)],
        [(-3.86, 6.55), (-3.24, 6.55), (-3.24, 5.93), (-2.77, 5.93), (-2.77, 5.38), (-3.86, 5.38)]]
LINES = [('ZAITOON', -1.51, 1.52, 6.69, 7.185), ('ASHRAF', -1.55, 1.36, 6.04, 6.535), ('IT PARK', -1.48, 1.48, 5.37, 5.875)]      # left, right, base line, top of the capitals

def px(x, y): return ((x - X0) / (X1 - X0) * W * SS, (Y1 - y) / (Y1 - Y0) * H * SS)
out = Image.new('RGBA', (W, H), (255, 255, 255, 0))
red = Image.new('L', (W * SS, H * SS)); d = ImageDraw.Draw(red)
for p in MARK: d.polygon([px(*q) for q in p], fill=255)
white = Image.new('L', red.size)
for text, x0, x1, y0, y1 in LINES:                     # set large, cut out, then brought to the measured width and height
    f = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 900); stroke = 20
    box = f.getbbox(text, stroke_width=stroke); t = Image.new('L', (box[2] - box[0] + 40, box[3] - box[1] + 40))
    ImageDraw.Draw(t).text((20 - box[0], 20 - box[1]), text, font=f, fill=255, stroke_width=stroke)
    t = t.crop(t.getbbox()); a, b = px(x0, y1), px(x1, y0)
    white.paste(255, (round(a[0]), round(a[1])), t.resize((round(b[0] - a[0]), round(b[1] - a[1])), Image.LANCZOS))
for colour, m in ((RED, red), (WHITE, white)): out.paste(Image.new('RGBA', (W, H), colour + (255,)), (0, 0), m.resize((W, H), Image.LANCZOS))
out.save(os.path.join(IMG, 'sign-zaitoon.png'), optimize=True)
print('sign-zaitoon.png made')
