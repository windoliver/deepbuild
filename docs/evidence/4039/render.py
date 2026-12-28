import json, sys, os, subprocess, hashlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont

src, outdir = sys.argv[1], sys.argv[2]
os.makedirs(outdir, exist_ok=True)
data = json.load(open(src))
PW, PH = 560, 400
HALF = {'plate': (0.25, 3.0, 3.5)}
CUBE = (0.5, 0.5, 0.5)
COL = {'asleep': (150, 158, 170), 'awake': (240, 160, 60), 'plate': (90, 140, 214)}
eye = np.array([13.0, 5.0, 10.0]); at = np.array([4.8, -0.3, 0.0]); up = np.array([0, 1.0, 0])
f = at - eye; f /= np.linalg.norm(f); r = np.cross(f, up); r /= np.linalg.norm(r); u = np.cross(r, f)
light = np.array([-0.4, 0.8, 0.5]); light /= np.linalg.norm(light)
FOCAL = 520.0

def rot(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])

FACES = [((0, 1, 3, 2), (-1, 0, 0)), ((4, 6, 7, 5), (1, 0, 0)), ((0, 4, 5, 1), (0, -1, 0)), ((2, 3, 7, 6), (0, 1, 0)), ((0, 2, 6, 4), (0, 0, -1)), ((1, 5, 7, 3), (0, 0, 1))]

def project(p):
    d = p - eye
    z = d @ f
    return (PW / 2 + FOCAL * (d @ r) / z, PH / 2 - FOCAL * (d @ u) / z), z

def panel(frame):
    img = Image.new('RGB', (PW, PH), (24, 26, 31))
    dr = ImageDraw.Draw(img)
    polys = []
    for b in frame['bodies']:
        h = np.array(HALF.get(b['id'], CUBE)); R = rot(b['q']); c = np.array(b['p'])
        corners = [c + R @ (h * np.array([sx, sy, sz])) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        base = COL['plate'] if b['id'] == 'plate' else COL['asleep' if b['asleep'] else 'awake']
        for idx, n in FACES:
            nw = R @ np.array(n, float)
            centre = sum(corners[i] for i in idx) / 4
            if nw @ (eye - centre) <= 0: continue
            shade = 0.35 + 0.65 * max(0.0, nw @ light)
            pts = []; depth = 0
            for i in idx:
                xy, z = project(corners[i]); pts.append(xy); depth += z
            polys.append((depth / 4, pts, tuple(int(v * shade) for v in base)))
    for _, pts, col in sorted(polys, key=lambda t: -t[0]):
        dr.polygon(pts, fill=col, outline=(20, 20, 24))
    return img

font = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 15)
small = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 13)
on_time = {fr['step']: fr for fr in data['on_time']}
seq = list(zip(data['rolled_back'], data['planted']))
TITLES = ['on time (no rollback)', 'this PR: rolled back 8 steps', 'planted: skips wake']
GOOD, BAD, INK = (60, 170, 90), (210, 60, 60), (230, 230, 235)
W = 3 * PW + 4 * 12; TOP, BOT = 56, 120; H = TOP + PH + BOT
frames = []
for k, (rb, pl) in enumerate(seq):
    step = rb['step']; ot = on_time[step]
    img = Image.new('RGB', (W, H), (245, 245, 247)); dr = ImageDraw.Draw(img)
    restored = rb['tag'] == 'restored'
    head = f"match step {step}" + ("   ← restored after rolling back from 610 (late entry for 603)" if restored else "")
    dr.text((12, 10), head, font=font, fill=(20, 20, 20))
    dr.text((12, 32), "fire at 602 · strike ≈607 · late entry arrives after 610 · grey = asleep, orange = awake", font=small, fill=(90, 90, 90))
    for i, (fr, title) in enumerate(zip((ot, rb, pl), TITLES)):
        x0 = 12 + i * (PW + 12)
        img.paste(panel(fr), (x0, TOP))
        y = TOP + PH + 8
        dr.text((x0, y), title, font=font, fill=(20, 20, 20))
        struck_awake = sum(1 for b in fr['bodies'] if b['id'] != 'plate' and not b['asleep'])
        dr.text((x0, y + 22), f"state hash {fr['hash']}", font=small, fill=(40, 40, 40))
        dr.text((x0, y + 40), f"cubes awake {struck_awake}/30 · world awake {fr['awake']}", font=small, fill=(40, 40, 40))
        if i:
            same = fr['hash'] == ot['hash']
            dr.text((x0, y + 60), "= on-time state, bit for bit" if same else "≠ on-time state", font=font, fill=GOOD if same else BAD)
    path = os.path.join(outdir, f"f{k:04d}.png"); img.save(path); frames.append((path, restored, step))
json.dump([(p, r, s) for p, r, s in frames], open(os.path.join(outdir, 'index.json'), 'w'))
print(len(frames))
