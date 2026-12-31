# Makes the tour photos in src/ from the camera originals.   Usage:  python make-photos.py [place ...]
# photos.json says which original belongs to which place, and where its small picture looks: [file, yaw, pitch, width in degrees].
# Only what is missing or older is made again. Afterwards run:  python make-phone.py
# retouch/<place>-X-Y.png is laid over the original at that spot, so the original itself is never changed.
#   src/photos/<place>.jpg   4096 wide, opens the place
#   src/hd/<place>/RC.jpg    the full 11904 pixels in 8 x 4 pieces, from 60 degrees up to 60 degrees down
#   src/thumbs/<place>.jpg   800 x 450, a straight view
import json, os, re, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
W, H, COLS, ROWS = 1488, 992, 8, 4


def save(im, out, q):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out + '.part', format='JPEG', quality=q, optimize=True)
    os.replace(out + '.part', out)


def straight(a, yaw, pitch, hfov, w=800, h=450):
    HH, WW = a.shape[:2]
    f = w / 2 / np.tan(np.radians(hfov / 2)); p, t = np.radians(pitch), np.radians(yaw); s = 2
    x, y = np.meshgrid((np.arange(w * s) + .5) / s - w / 2, (np.arange(h * s) + .5) / s - h / 2)
    up, z = -y * np.cos(p) + f * np.sin(p), y * np.sin(p) + f * np.cos(p)
    X, Z = x * np.cos(t) + z * np.sin(t), -x * np.sin(t) + z * np.cos(t)
    u = ((np.arctan2(X, Z) / (2 * np.pi) + .5) * WW).astype(int) % WW
    v = np.clip(((.5 - np.arctan2(up, np.hypot(X, Z)) / np.pi) * HH).astype(int), 0, HH - 1)
    return Image.fromarray(a[v, u]).resize((w, h), Image.LANCZOS)


def place(job):
    n, (file, yaw, pitch, hfov) = job
    src = os.path.join(ROOT, file)
    fixes = [(os.path.join(ROOT, 'retouch', x), int(m[1]), int(m[2])) for x in sorted(os.listdir(os.path.join(ROOT, 'retouch'))) if (m := re.fullmatch(re.escape(n) + r'-(\d+)-(\d+)\.png', x))]
    newest = max(os.path.getmtime(p) for p in [src] + [x[0] for x in fixes])
    outs = [f'{SRC}/photos/{n}.jpg', f'{SRC}/thumbs/{n}.jpg'] + [f'{SRC}/hd/{n}/{r}{c}.jpg' for r in range(ROWS) for c in range(COLS)]
    if all(os.path.exists(o) and os.path.getmtime(o) >= newest for o in outs) and n not in sys.argv[1:]:
        return n, False
    im = Image.open(src).convert('RGB')
    if im.size != (W * COLS, W * COLS // 2):
        raise SystemExit(f'{file}: {im.size}, expected {W * COLS} x {W * COLS // 2}')
    for p, x, y in fixes:
        im.paste(Image.open(p).convert('RGB'), (x, y))
    small = im.resize((4096, 2048), Image.LANCZOS)
    save(small, outs[0], 82)
    save(straight(np.asarray(small), yaw, pitch, hfov), outs[1], 80)
    top = (im.size[1] - H * ROWS) // 2
    for r in range(ROWS):
        for c in range(COLS):
            save(im.crop((c * W, top + r * H, (c + 1) * W, top + (r + 1) * H)), f'{SRC}/hd/{n}/{r}{c}.jpg', 80)
    return n, True


if __name__ == '__main__':
    jobs = [j for j in json.load(open(os.path.join(ROOT, 'photos.json'), encoding='utf-8')).items() if len(sys.argv) < 2 or j[0] in sys.argv[1:]]
    with Pool(5) as pool:
        for i, (n, made) in enumerate(pool.imap_unordered(place, jobs)):
            print(f'{i + 1}/{len(jobs)}  {n}  {"made" if made else "up to date"}', flush=True)
