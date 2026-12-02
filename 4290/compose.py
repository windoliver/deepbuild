import glob, os, subprocess
from PIL import Image, ImageDraw, ImageFont
font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 17)
small = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 14)
CASES = {
 'hinge': ('Two links, revolute elbow with limits -176.0° to -4.0°',
   'BEFORE (merge base): starts at 0°, outside its limits; turns 2.3° and drifts 19 mm in 2 s',
   'AFTER (this PR): starts at -4.00°, report placed: [elbow, -4.00]; still after 2 s'),
 'chain': ('Three links, shoulder limits -176.0° to -4.0°, elbow -90° to 90°',
   'BEFORE: whole chain starts straight at 0°; limits pull it, both bars move',
   'AFTER: shoulder at -4.00°, elbow carried with it; anchors meet, nothing moves'),
 'slide': ('Prismatic slide with limits 0.02 m to 0.10 m',
   'BEFORE: carriage starts at 0 m, 2 cm short of its range',
   'AFTER: carriage starts at 0.02 m, report placed: [slide, 0.02]'),
}
def panel(before, after, title, cb, ca, legend):
    a, b = Image.open(before).convert('RGB'), Image.open(after).convert('RGB')
    w, h = a.size
    out = Image.new('RGB', (2*w + 10, h + 100), (245, 245, 245))
    out.paste(a, (0, 44)); out.paste(b, (w + 10, 44))
    d = ImageDraw.Draw(out)
    d.text((10, 12), title, fill=(20, 20, 20), font=font)
    d.text((10, h + 52), cb, fill=(160, 30, 30), font=small)
    d.text((w + 20, h + 52), ca, fill=(0, 110, 40), font=small)
    d.text((10, h + 76), legend, fill=(80, 80, 80), font=small)
    return out
for n, (t, cb, ca) in CASES.items():
    panel(f'out/{n}-before.png', f'out/{n}-after.png', t, cb, ca, 'Grey: each body at step 0. Sand: the same body after 2 s baked with gravity off and no input (sand hidden under grey = it did not move).').save(f'{n}-4290.png')
    os.makedirs(f'v/{n}', exist_ok=True)
    frames = sorted(glob.glob(f'out/frames/{n}-before-*.png'))
    for i, f in enumerate(frames):
        k = int(f[-7:-4])
        panel(f, f.replace('-before-', '-after-'), f'{t}   t = {k/120:.2f} s', cb, ca, 'Baked with gravity off and no input; each frame is the bodies at that step.').save(f'v/{n}/{i:03d}.png')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '30', '-i', f'v/{n}/%03d.png', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', f'{n}-4290.mp4'], check=True)
