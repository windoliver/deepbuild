import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORK = join(tmpdir(), 'deep-5966-evidence');
const OUT = join(WORK, 'out');
const PARTS = join(WORK, 'parts');
const DUMPS = process.argv[2];
const INK = [0.12, 0.12, 0.13];
const MUTED = [0.4, 0.41, 0.44];
const GOOD = [0.05, 0.45, 0.2];
const BAD = [0.7, 0.15, 0.12];
const GROUND = [0.97, 0.97, 0.96];
const GAP = 16;

rmSync(OUT, { recursive: true, force: true });
rmSync(PARTS, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
mkdirSync(PARTS, { recursive: true });

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 6).join(' ')}: ${r.stderr}`);
  return r.stdout;
};
const composer = join(WORK, 'compose');
run('swiftc', ['-O', '-o', composer, join(HERE, '../3807/compose.swift')]);
const compose = (width, height, frames, name) => {
  const file = join(WORK, `${name}.json`);
  writeFileSync(file, JSON.stringify({ width, height, ground: GROUND, frames }));
  run(composer, [file]);
};
const text = (s, x, y, size, o = {}) => ({ text: s, x, y, size, color: o.color ?? INK, bold: o.bold ?? false, mono: o.mono ?? false });
const ffmpeg = (args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);

const hashes = (dir) => Object.fromEntries(readFileSync(join(DUMPS, dir, 'hashes.txt'), 'utf8').trim().split('\n').map((l) => {
  const [kind, name, hash] = l.split(' ');
  return [`${kind} ${name}`, hash];
}));
const frameOf = (dir, file, [w, h], k = 0) => readFileSync(join(DUMPS, dir, file)).subarray(k * w * h * 4, (k + 1) * w * h * 4);

function png(bgra, [w, h], name, zoom) {
  const raw = join(PARTS, `${name}.bgra`);
  writeFileSync(raw, bgra);
  const out = join(PARTS, `${name}.png`);
  ffmpeg(['-f', 'rawvideo', '-pixel_format', 'bgra', '-video_size', `${w}x${h}`, '-i', raw, '-vf', `scale=iw*${zoom}:ih*${zoom}:flags=neighbor`, '-frames:v', '1', out]);
  return out;
}

function difference(a, b, size, name, zoom) {
  const out = Buffer.alloc(a.length);
  let differ = 0;
  let most = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    if (d > 0) differ++;
    most = Math.max(most, d);
    const v = d === 0 ? 24 : Math.min(255, 160 + d * 16);
    out[i] = d === 0 ? 24 : 32;
    out[i + 1] = d === 0 ? 24 : 32;
    out[i + 2] = v;
    out[i + 3] = 255;
  }
  return { file: png(out, size, name, zoom), differ, most };
}

function cropped(bgra, [w], [x, y, cw, ch]) {
  const out = Buffer.alloc(cw * ch * 4);
  for (let row = 0; row < ch; row++) bgra.copy(out, row * cw * 4, ((y + row) * w + x) * 4, ((y + row) * w + x + cw) * 4);
  return out;
}

const short = (h) => (h ? h.slice(0, 16) : 'none');
const pinMark = (h, pin) => (h === pin ? { s: `${short(h)} = the pin`, color: GOOD } : { s: `${short(h)} ≠ the pin ${short(pin)}`, color: BAD });

function swaySheet() {
  const before = hashes('sway-before');
  const head = hashes('head-sway');
  const pins = { t0: '4e3bbe457d45cf48', 't1.25': '4bda017f02b00599' };
  const zoom = 3;
  const [w, h] = [160 * zoom, 120 * zoom];
  const W = 3 * w + 4 * GAP;
  const ROW = h + 64;
  const H = 110 + 2 * ROW + GAP;
  const items = [
    text("#2657 AC6's pinned Metal frames: the swaying tree before #1858 and on this PR's head", GAP, 16, 21, { bold: true }),
    text('989281abcd (#1858, PR #4198): one document seed, hash(id) when it names none, read by every module. This document names none, so its sway reads another seed. Drawn as the test draws them (160×120, shown ×3).', GAP, 50, 13, { color: MUTED }),
    text('before: 989281abcd^, the commit the pins were drawn on', GAP, 80, 14, { bold: true }),
    text("after: this PR's head", GAP + w + GAP, 80, 14, { bold: true }),
    text('difference (red where any channel moved)', GAP + 2 * (w + GAP), 80, 14, { bold: true }),
  ];
  ['t0', 't1.25'].forEach((t, row) => {
    const y = 110 + row * ROW;
    const file = `pinned-${t}-160x120.bgra`;
    const a = frameOf('sway-before', file, [160, 120]);
    const b = frameOf('head-sway', file, [160, 120]);
    const d = difference(a, b, [160, 120], `sway-diff-${t}`, zoom);
    items.push({ img: png(a, [160, 120], `sway-before-${t}`, zoom), x: GAP, y, w, h });
    items.push({ img: png(b, [160, 120], `sway-head-${t}`, zoom), x: GAP + w + GAP, y, w, h });
    items.push({ img: d.file, x: GAP + 2 * (w + GAP), y, w, h });
    const [pb, ph] = [pinMark(before[`pinned ${t}`], pins[t]), pinMark(head[`pinned ${t}`], pins[t])];
    items.push(text(`t = ${t === 't0' ? '0' : '1.25'} s  ${pb.s}`, GAP, y + h + 8, 12, { mono: true, color: pb.color }));
    items.push(text(`t = ${t === 't0' ? '0' : '1.25'} s  ${ph.s}`, GAP + w + GAP, y + h + 8, 12, { mono: true, color: ph.color }));
    items.push(text(`${d.differ} of ${160 * 120} pixels differ`, GAP + 2 * (w + GAP), y + h + 8, 12, { mono: true }));
  });
  compose(W, H, [{ out: join(OUT, 'sway-moved.png'), items }], 'sway-sheet');
}

function swayFilm() {
  const cap = join(PARTS, 'sway-film-caption.png');
  const W = 2 * 480 + GAP;
  compose(W, 74, [{ out: cap, items: [
    text('The same swaying tree for 6 s at 24 frames a second: before #1858 (left, 989281abcd^) and this PR\'s head (right)', 0, 10, 15, { bold: true }),
    text('after #1858 the sway reads the seed taken from the document\'s id, as the document names none', 0, 42, 13, { color: MUTED }),
  ] }], 'sway-film-caption');
  ffmpeg([
    '-loop', '1', '-framerate', '24', '-i', cap,
    '-f', 'rawvideo', '-pixel_format', 'bgra', '-video_size', '480x360', '-framerate', '24', '-i', join(DUMPS, 'sway-before', 'film-480x360-24fps.bgra'),
    '-f', 'rawvideo', '-pixel_format', 'bgra', '-video_size', '480x360', '-framerate', '24', '-i', join(DUMPS, 'head-sway', 'film-480x360-24fps.bgra'),
    '-filter_complex', `[1:v]pad=${480 + GAP}:360:0:0:color=0xf7f7f5[a];[a][2:v]hstack=inputs=2:shortest=1[v];[0:v][v]vstack=inputs=2:shortest=1,pad=iw+${2 * GAP}:ih+${2 * GAP}:${GAP}:${GAP}:color=0xf7f7f5,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[o]`,
    '-map', '[o]', '-frames:v', '144', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-crf', '18', '-movflags', '+faststart',
    join(OUT, 'sway-moved.mp4'),
  ]);
}

function insetSheet() {
  const before = hashes('inset-before');
  const head = hashes('head-inset');
  const pin = '92b801a7aaeeec21';
  const zoom = 2;
  const [w, h] = [320 * zoom, 240 * zoom];
  const W = 3 * w + 4 * GAP;
  const ZOOMS = [
    { what: 'inside the inset, beside the far boxes\' shadows', box: [128, 112, 40, 18], zoom: 10 },
    { what: 'the edge of the shadow on the floor', box: [20, 194, 96, 18], zoom: 6 },
  ];
  const zoomRows = ZOOMS.map((z) => z.box[3] * z.zoom + 64);
  const H = 110 + h + 70 + zoomRows.reduce((x, y) => x + y, 0);
  const file = 'inset-with-far-boxes-320x240.bgra';
  const a = frameOf('inset-before', file, [320, 240]);
  const b = frameOf('head-inset', file, [320, 240]);
  const d = difference(a, b, [320, 240], 'inset-diff', zoom);
  const [pb, ph] = [pinMark(before['inset with-far-boxes'], pin), pinMark(head['inset with-far-boxes'], pin)];
  compose(W, H, [{ out: join(OUT, 'inset-moved.png'), items: [
    text("#3016 AC5's pinned Metal frame: a view inset whose own sun cascades shade boxes 40 m away, before #4808 and on this PR's head", GAP, 16, 21, { bold: true }),
    text("c228d141bb (#4808, PR #4886): a grazing key sun no longer stripes flat ground with its own shadow. Drawn as the test draws it (320×240, shown ×2).", GAP, 50, 13, { color: MUTED }),
    text('before: c228d141bb^, the commit the pin was drawn on', GAP, 80, 14, { bold: true }),
    text("after: this PR's head", GAP + w + GAP, 80, 14, { bold: true }),
    text('difference (red where any channel moved)', GAP + 2 * (w + GAP), 80, 14, { bold: true }),
    { img: png(a, [320, 240], 'inset-before', zoom), x: GAP, y: 110, w, h },
    { img: png(b, [320, 240], 'inset-head', zoom), x: GAP + w + GAP, y: 110, w, h },
    { img: d.file, x: GAP + 2 * (w + GAP), y: 110, w, h },
    text(pb.s, GAP, 110 + h + 8, 12, { mono: true, color: pb.color }),
    text(ph.s, GAP + w + GAP, 110 + h + 8, 12, { mono: true, color: ph.color }),
    text(`${d.differ} of ${320 * 240} pixels differ, by at most ${d.most} of 255`, GAP + 2 * (w + GAP), 110 + h + 8, 12, { mono: true }),
    ...ZOOMS.flatMap((z, k) => {
      const y = 110 + h + 70 + zoomRows.slice(0, k).reduce((x, v) => x + v, 0);
      const [zw, zh] = [z.box[2] * z.zoom, z.box[3] * z.zoom];
      const [ca, cb] = [cropped(a, [320], z.box), cropped(b, [320], z.box)];
      const cd = difference(ca, cb, [z.box[2], z.box[3]], `inset-zoom-diff-${k}`, z.zoom);
      return [
        text(`${z.what}: ${z.box[2]}×${z.box[3]} px at (${z.box[0]}, ${z.box[1]}), shown ×${z.zoom} · ${cd.differ} pixels differ, by at most ${cd.most} of 255`, GAP, y, 14, { bold: true }),
        { img: png(ca, [z.box[2], z.box[3]], `inset-zoom-before-${k}`, z.zoom), x: GAP, y: y + 30, w: zw, h: zh },
        { img: png(cb, [z.box[2], z.box[3]], `inset-zoom-head-${k}`, z.zoom), x: 2 * GAP + zw, y: y + 30, w: zw, h: zh },
        { img: cd.file, x: 3 * GAP + 2 * zw, y: y + 30, w: zw, h: zh },
      ];
    }),
  ] }], 'inset-sheet');
}

function equalFrames() {
  const pairs = [['head-outline', 'base-outline'], ['head-sway', 'base-sway'], ['head-inset', 'base-inset']];
  return pairs.map(([head, base]) => {
    const [a, b] = [hashes(head), hashes(base)];
    const keys = Object.keys(a);
    const equal = keys.filter((k) => a[k] === b[k]).length;
    return { what: head.replace('head-', ''), equal, of: keys.length, ok: equal === keys.length && keys.length === Object.keys(b).length };
  });
}

function fixSheet() {
  const counts = equalFrames();
  const head = hashes('head-outline');
  const base = hashes('base-outline');
  const picks = [0, 36, 72, 108];
  const [w, h] = [480, 360];
  const W = 2 * w + 3 * GAP + 280;
  const ROW = h + 40;
  const H = 150 + 2 * ROW;
  const items = [
    text("This PR's fix changes no picture: the outlined scene before the fix (merge base) and after it (this PR's head)", GAP, 16, 21, { bold: true }),
    text('Two outlined lathes and an outlined box under an orbiting camera, so the outline grid is fitted every frame. Left: merge base. Right: this PR\'s head.', GAP, 50, 13, { color: MUTED }),
  ];
  counts.forEach((c, i) => items.push(text(`${c.what}: ${c.equal} of ${c.of} frames hash equal at the merge base and at the head`, GAP, 76 + i * 20, 13, { mono: true, color: c.ok ? GOOD : BAD })));
  picks.slice(0, 2).forEach((k, row) => {
    const y = 150 + row * ROW;
    const a = frameOf('base-outline', 'outlined-480x360-24fps.bgra', [w, h], k);
    const b = frameOf('head-outline', 'outlined-480x360-24fps.bgra', [w, h], k);
    items.push({ img: png(a, [w, h], `outline-base-${k}`, 1), x: GAP, y, w, h });
    items.push({ img: png(b, [w, h], `outline-head-${k}`, 1), x: 2 * GAP + w, y, w, h });
    const same = base[`outlined ${k}`] === head[`outlined ${k}`];
    items.push(text(`frame ${k} (t = ${k / 4} s)`, 3 * GAP + 2 * w, y + 8, 14, { bold: true }));
    items.push(text(`base ${short(base[`outlined ${k}`])}`, 3 * GAP + 2 * w, y + 34, 12, { mono: true }));
    items.push(text(`head ${short(head[`outlined ${k}`])}`, 3 * GAP + 2 * w, y + 54, 12, { mono: true }));
    items.push(text(same ? 'equal' : 'DIFFERENT', 3 * GAP + 2 * w, y + 74, 12, { mono: true, color: same ? GOOD : BAD }));
  });
  compose(W, H, [{ out: join(OUT, 'fix-unchanged.png'), items }], 'fix-sheet');
  const cap = join(PARTS, 'fix-film-caption.png');
  compose(2 * w + GAP, 74, [{ out: cap, items: [
    text('The outlined scene before the fix (left, merge base) and after it (right, this PR\'s head): 144 frames, 6 s at 24 frames a second', 0, 10, 15, { bold: true }),
    text(counts.map((c) => `${c.what} ${c.equal}/${c.of} equal`).join(' · '), 0, 42, 13, { mono: true, color: counts.every((c) => c.ok) ? GOOD : BAD }),
  ] }], 'fix-film-caption');
  ffmpeg([
    '-loop', '1', '-framerate', '24', '-i', cap,
    '-f', 'rawvideo', '-pixel_format', 'bgra', '-video_size', `${w}x${h}`, '-framerate', '24', '-i', join(DUMPS, 'base-outline', 'outlined-480x360-24fps.bgra'),
    '-f', 'rawvideo', '-pixel_format', 'bgra', '-video_size', `${w}x${h}`, '-framerate', '24', '-i', join(DUMPS, 'head-outline', 'outlined-480x360-24fps.bgra'),
    '-filter_complex', `[1:v]pad=${w + GAP}:${h}:0:0:color=0xf7f7f5[a];[a][2:v]hstack=inputs=2:shortest=1[v];[0:v][v]vstack=inputs=2:shortest=1,pad=iw+${2 * GAP}:ih+${2 * GAP}:${GAP}:${GAP}:color=0xf7f7f5,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[o]`,
    '-map', '[o]', '-frames:v', '144', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-crf', '18', '-movflags', '+faststart',
    join(OUT, 'fix-unchanged.mp4'),
  ]);
  return counts;
}

const have = (...dirs) => DUMPS && dirs.every((d) => existsSync(join(DUMPS, d, 'hashes.txt')));
if (have('sway-before', 'head-sway')) {
  swaySheet();
  swayFilm();
}
if (have('inset-before', 'head-inset')) insetSheet();
if (have('head-outline', 'base-outline', 'head-sway', 'base-sway', 'head-inset', 'base-inset')) console.log(JSON.stringify(fixSheet()));
console.log(OUT);
