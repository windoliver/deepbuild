import json, math, sys
from PIL import Image, ImageDraw, ImageFont
d = json.load(open(sys.argv[1])); out = sys.argv[2]
rows = d['checkpoints']
F = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 14); f = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 12)
W, H = 1400, 760; img = Image.new('RGB', (W, H), (255, 255, 255)); dr = ImageDraw.Draw(img)
L, R = 90, W - 30
def xs(s): return L + (R - L) * s / 600
def box(top, bot, title):
    dr.text((L, top - 26), title, font=F, fill=(20, 20, 20)); dr.rectangle([L, top, R, bot], outline=(180, 180, 180))
top1, bot1 = 50, 330
box(top1, bot1, 'Bytes per physics rollback checkpoint, match steps 0–599, copy 1 (log scale)')
lo, hi = 3, 7
def yb(b): return bot1 - (bot1 - top1) * (math.log10(max(b, 10**lo)) - lo) / (hi - lo)
for e in range(lo, hi + 1):
    y = yb(10**e); dr.line([L, y, R, y], fill=(235, 235, 235)); dr.text((10, y - 7), {3: '1 KB', 4: '10 KB', 5: '100 KB', 6: '1 MB', 7: '10 MB'}[e], font=f, fill=(100, 100, 100))
dr.rectangle([xs(300), top1 + 1, R - 1, bot1 - 1], fill=(246, 250, 246))
dr.text((xs(300) + 6, top1 + 6), 'steady: 200 spinners awake, 3,800 static or asleep', font=f, fill=(60, 120, 70))
dr.line([(xs(r['step']), yb(r['full'])) for r in rows if r['full']], fill=(200, 60, 60), width=2)
dr.line([(xs(r['step']), yb(r['bytes'])) for r in rows if r['bytes'] > 0], fill=(40, 140, 70), width=2)
st = [r for r in rows if r['step'] >= 300]
share = max(r['bytes'] / r['full'] for r in st)
dr.text((L + 8, top1 + 6), f"red: ring \"full\" (the merge base's whole-world save), {st[0]['full']/1e6:.2f} MB", font=f, fill=(200, 60, 60))
dr.text((L + 8, top1 + 24), f"green: this PR's filtered save; steady max {share*100:.1f}% of full (line: 20%)", font=f, fill=(40, 140, 70))
dr.line([(xs(300), yb(0.2 * st[0]['full'])), (R, yb(0.2 * st[0]['full']))], fill=(120, 120, 120), width=1)
for s in (0, 100, 200, 300, 400, 500, 599): dr.text((xs(s) - 10, bot1 + 4), str(s), font=f, fill=(100, 100, 100))
top2, bot2 = 400, 680
box(top2, bot2, 'Save time per checkpoint (thread CPU ms), steady steps 300–599, copy 1')
ms = [r['save_ms'] for r in st]; mx = 0.6
def ym(v): return bot2 - (bot2 - top2) * min(v, mx) / mx
for v in (0, 0.15, 0.3, 0.45, 0.6):
    y = ym(v); dr.line([L, y, R, y], fill=(235, 235, 235) if v != 0.15 else (200, 60, 60)); dr.text((20, y - 7), f'{v:.2f}', font=f, fill=(100, 100, 100))
def x2(s): return L + (R - L) * (s - 300) / 300
for r in st: dr.line([x2(r['step']), ym(0), x2(r['step']), ym(r['save_ms'])], fill=(40, 140, 70), width=2)
rd = d['reading']
dr.text((L + 8, top2 + 6), f"p95 {rd['p95_ms']:.3f} ms at a 1-minute load of {rd['load1']} on {rd['cores']} cores (red line: the 0.15 ms budget)", font=f, fill=(20, 20, 20))
s = d['strike']
dr.text((L, 700), f"Strike match (AC2 world): {s['rollbacks']} rollback; the state restored at step 603 hashes {s['restored']['hash']}, the on-time pre-impact hash {s['pre_impact_hash']};", font=f, fill=(20, 20, 20))
dr.text((L, 720), f"{len(s['restored']['awake'])} bodies awake after the restore (200 spinners and the launched plate; all 30 wall cubes asleep); {sum(a['same'] for a in s['after'])} of {len(s['after'])} later hashes equal the on-time run's.", font=f, fill=(20, 20, 20))
img.save(out)
