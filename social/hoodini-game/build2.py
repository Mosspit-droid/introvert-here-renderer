# v2: one continuous planned run on the High Street, cropped to follow Hoodini, few captions.
from PIL import Image, ImageDraw, ImageFont
import json, sys, os
R = '/tmp/claude-0/-home-user-introvert-here-renderer/4ab629f5-a09c-57e5-b099-991498568ce9/scratchpad/r1/'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'f2'
os.makedirs(OUT, exist_ok=True)
FB = '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'; FS = '/usr/share/fonts/opentype/inter/Inter-SemiBold.otf'
W, H = 1080, 1920; FPS = 30; BG = (253, 232, 179); INK = (28, 24, 30)
tv = Image.open('title-card.png').convert('RGB'); art = tv.crop((0, 570, 1080, 1040))
smallart = art.resize((540, 235), Image.LANCZOS)
st = json.load(open(R + 'states.json'))
e = lambda x: max(0, min(1, x)) ** 2 * (3 - 2 * max(0, min(1, x)))

def text(im, s, y, size, font=FB, col=INK, alpha=255):
    ov = Image.new('RGBA', im.size, (0, 0, 0, 0)); dd = ImageDraw.Draw(ov); f = ImageFont.truetype(font, size)
    for i, line in enumerate(s.split('\n')):
        bb = dd.textbbox((0, 0), line, font=f); dd.text(((W - (bb[2] - bb[0])) / 2 - bb[0], y + i * int(size * 1.2)), line, font=f, fill=col + (alpha,))
    im.alpha_composite(ov)

n = 0
def save(im):
    global n; im.convert('RGB').save(f'{OUT}/%05d.png' % n); n += 1

# 1. title (1.8 s)
for k in range(int(2.6 * FPS)):
    t = k / FPS; im = Image.new('RGBA', (W, H), BG + (255,))
    z = 1 + 0.03 * t / 2.6; a2 = tv.resize((int(W * z), int(H * z)), Image.LANCZOS); im.paste(a2, (int((W - W * z) / 2), int((H - H * z) / 2)))
    text(im, 'What lengths would\nyou go to to avoid\nconversation?', 1210, 84, alpha=int(255 * e((t - 0.3) / 0.4))); save(im)

# 2. one continuous run, crop follows Hoodini (smoothed)
A, B = int(1.0 * FPS), int(19.6 * FPS)
CS, CY = 680, 40                       # crop size and top (skips the HUD strip)
sx = [(s['x'] - s['v']['cam']) * s['v']['u'] for s in st]
cx, sm = [], sx[A]
for i in range(len(sx)):
    sm += (sx[i] - sm) * 0.08; cx.append(sm)
CAPS = [(1.0, 'Avoid everyone.'), (5.0, 'Walk straight\nthrough the crowd.'), (7.6, 'Never queue.\nNever chat.'), (12.6, 'Collect the keys.'), (15.5, 'Avoid old\nschool friends.')]
def cap_at(t):
    c = [q for q in CAPS if q[0] <= t]; return c[-1] if c else CAPS[0]
for i in range(A, B):
    t = i / FPS; im = Image.new('RGBA', (W, H), BG + (255,))
    x0 = int(max(0, min(1280 - CS, cx[i] - CS * 0.42)))
    g = Image.open(R + '%05d.jpg' % i).convert('RGB').crop((x0, CY, x0 + CS, CY + CS)).resize((1080, 1080), Image.LANCZOS)
    im.paste(g, (0, 470)); ImageDraw.Draw(im).rectangle([0, 470, 1079, 1549], outline=INK, width=8)
    c0, cap = cap_at(t); a = e((t - c0) / 0.25) if c0 > 1.0 else 1
    text(im, cap, 190, 84, alpha=int(255 * a)); im.paste(smallart, (270, 1610)); save(im)

# 3. end card (2.6 s)
for k in range(int(2.6 * FPS)):
    t = k / FPS; im = Image.new('RGBA', (W, H), BG + (255,)); im.paste(tv, (0, 0))
    text(im, 'Free to play.', 1150, 92, alpha=int(255 * e(t / 0.4)))
    text(im, 'introverthere.com', 1290, 62, font=FS, alpha=int(255 * e((t - 0.5) / 0.4))); save(im)
print(n, n / FPS)
