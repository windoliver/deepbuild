import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , pngDir, outDir] = process.argv;
const INK = '#1f2328', MUTED = '#59636e';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const W = 960, H = 540, GAP = 24, STRIP = 190;
const REFUSED = 'Before: the merge base can\'t build these shapes, and before the shapes-mode fix in this PR physics_shapes refused them (physics_refused: "… built from its source … read without it").';

const PANELS = {
  road: ['AC1: the road, mesh {from: {item: road}}, built from the extruded closed loop (256 rings), with the kart on it', 'Left: deep_show, plain. Right: deep_show in physics_shapes mode, the collision triangles on the drawn road.'],
  roadclose: ['AC1: the start of the road, close up: the kart\'s 1.6 × 0.3 × 3 m chassis rides 0.68 m up on its ray-cast wheels over the built mesh', 'Left: plain. Right: physics_shapes; the road\'s triangles follow its 0.2 m-thick extrusion.'],
  block: ['AC4: decompose {max_hulls: 4} over the 2 m L-block gives 2 convex hulls, outlined over the drawn glTF', 'Right at 3 s: a 0.2 m sphere dropped at (0.8, 1.0) rests on the tall half at y 2.200 (top 2 m + radius).'],
  crate: ['AC6: box {from} over a crate turned 30°: the oriented box sits on the crate\'s faces (half extents within 1 mm, blind test PASS)', 'Left: the drawn glTF crate. Right: physics_shapes, the built box.'],
  chair: ['AC6: box {from: [seat, leg_1..4]} gives a compound of 5 boxes, one per part', 'Left: the drawn glTF chair. Right: physics_shapes, each box tight on its part.'],
  level: ['AC3: the glTF level: mesh {from: floor} (a 32 × 32 height field) and convex {from: pillar}', 'Left: the drawn glTF. Right: physics_shapes, the floor\'s triangles and the pillar\'s hull.'],
};

for (const [name, caption] of Object.entries(PANELS)) {
  const img = (side) => `data:image/png;base64,${readFileSync(join(pngDir, `${name}-${side}.png`)).toString('base64')}`;
  const w = 2 * W + GAP, h = H + STRIP;
  const lines = [...caption, REFUSED].map((t, i) => `<text x="24" y="${H + 40 + i * 34}" font-size="21" fill="${i ? MUTED : INK}" font-family="Helvetica">${esc(t)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}"><rect width="${w}" height="${w}" fill="#fff"/><image x="0" y="0" width="${W}" height="${H}" xlink:href="${img('plain')}"/><image x="${W + GAP}" y="0" width="${W}" height="${H}" xlink:href="${img('shapes')}"/><rect x="${W}" width="${GAP}" height="${H}" fill="#d0d7de"/><rect y="${H}" width="${w}" height="${STRIP}" fill="#f6f8fa"/><line x1="0" x2="${w}" y1="${H}" y2="${H}" stroke="#d0d7de"/>${lines}</svg>`;
  const svgPath = join(outDir, `${name}.svg`);
  writeFileSync(svgPath, svg);
  execFileSync('qlmanage', ['-t', '-s', String(w), '-o', outDir, svgPath], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${svgPath}.png`, '-vf', `crop=${w}:${h}:0:0`, join(outDir, `${name}.png`)]);
  rmSync(`${svgPath}.png`);
  rmSync(svgPath);
}
