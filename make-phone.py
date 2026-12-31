# Makes the light set of photos that the website gives to phones: src/phone/.   Usage:  python make-phone.py
# Run it after changing something in src/photos, src/thumbs or src/hd. Only what is missing or older is made again.
#   photos/<place>.jpg   2048 wide, opens the place at once
#   hd/<place>/RC.webp   the sharp photo in 4 x 2 pieces (5952 x 1984), laid over it a moment later
#   thumbs/<place>.jpg   400 wide
import glob, os, sys
from multiprocessing import Pool
from PIL import Image

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'src')
COLS, ROWS, W, H = 4, 2, 1488, 992                       # pieces for phones; the full-size photo has 8 x 4 pieces of the same size


def old(out, *made_from):
    return not os.path.exists(out) or os.path.getmtime(out) < max(os.path.getmtime(f) for f in made_from)


def save(im, out, **how):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out + '.part', **how)
    os.replace(out + '.part', out)


def place(n):
    done = 0
    for kind, size, q in (('photos', (2048, 1024), 78), ('thumbs', (400, 225), 80)):
        a, b = f'{SRC}/{kind}/{n}.jpg', f'{SRC}/phone/{kind}/{n}.jpg'
        if old(b, a):
            save(Image.open(a).convert('RGB').resize(size, Image.LANCZOS), b, format='JPEG', quality=q, optimize=True)
            done += 1
    if os.path.isdir(f'{SRC}/hd/{n}'):
        for r in range(ROWS):
            for c in range(COLS):
                four = [[f'{SRC}/hd/{n}/{r * 2 + y}{c * 2 + x}.jpg' for x in (0, 1)] for y in (0, 1)]
                b = f'{SRC}/phone/hd/{n}/{r}{c}.webp'
                if old(b, *four[0], *four[1]):
                    big = Image.new('RGB', (W * 2, H * 2))
                    for y in (0, 1):
                        for x in (0, 1):
                            big.paste(Image.open(four[y][x]), (x * W, y * H))
                    save(big.resize((W, H), Image.LANCZOS), b, format='WEBP', quality=76, method=4)
                    done += 1
    return n, done


if __name__ == '__main__':
    names = sorted(os.path.basename(f)[:-4] for f in glob.glob(f'{SRC}/photos/*.jpg'))
    with Pool(int(sys.argv[1]) if len(sys.argv) > 1 else 3) as pool:
        made = sum(d for _, d in pool.imap_unordered(place, names))
    size = lambda k: sum(os.path.getsize(f) for f in glob.glob(f'{SRC}/phone/{k}/**/*.*', recursive=True)) / 1048576
    print(f'{len(names)} places, {made} files made; photos {size("photos"):.1f} MB, sharp {size("hd"):.1f} MB, thumbs {size("thumbs"):.1f} MB')
