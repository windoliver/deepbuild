import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const { decodePng, encodePng } = await import(join(REPO, 'packages', 'jobs', 'import', 'tilemap', 'png.mjs'));
const t448 = await import(join(REPO, 'tests', 'acceptance', '448', 'helpers.ts'));
const t501 = await import(join(REPO, 'tests', 'acceptance', '501', 'helpers.ts'));
const t1635 = await import(join(REPO, 'tests', 'acceptance', '1635', 'helpers.ts'));

const SIZE = [480, 270];
const FORMATS = ['sky.hdr', 'sky.exr', 'sky.jpg', 'sky.ktx2'];
const BINS = { main: process.env.DEEP_1635_MAIN_BIN, branch: join(REPO, 'target', 'debug', 'deep-gpu') };
const SHOW = join(REPO, 'target', 'debug', 'deep-show');
const LOOK = t448.look('filmic', 2);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const BG = [44, 46, 52, 255];
const INK = [235, 236, 240, 255];
const GAP = 8;
const LABEL_W = 120;
const LABEL_H = 26;

const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'], D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'], H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'], J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'], S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'], U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'], W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'], Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'], 0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'], 2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'], 6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'], '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'], ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
};

function canvas(width, height) {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < data.length; i += 4) BG.forEach((v, k) => { data[i + k] = v; });
  return { width, height, data };
}

function blit(dst, src, x0, y0) {
  for (let y = 0; y < src.height; y++) Buffer.from(src.data.buffer, src.data.byteOffset, src.data.length).copy(dst.data, ((y0 + y) * dst.width + x0) * 4, y * src.width * 4, (y + 1) * src.width * 4);
}

function text(dst, words, x0, y0, scale = 2) {
  [...words.toUpperCase()].forEach((ch, n) => {
    (GLYPHS[ch] ?? GLYPHS[' ']).forEach((row, gy) => [...row].forEach((bit, gx) => {
      if (bit !== '1') return;
      for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
        const at = ((y0 + gy * scale + sy) * dst.width + x0 + (n * 6 + gx) * scale + sx) * 4;
        INK.forEach((v, k) => { dst.data[at + k] = v; });
      }
    }));
  });
}

function sheet(columns, rows, cell) {
  const out = canvas(LABEL_W + columns.length * (SIZE[0] + GAP), LABEL_H + rows.length * (SIZE[1] + GAP));
  columns.forEach((c, i) => text(out, c, LABEL_W + i * (SIZE[0] + GAP) + 6, 6));
  rows.forEach((r, j) => {
    text(out, r, 6, LABEL_H + j * (SIZE[1] + GAP) + SIZE[1] / 2 - 7);
    columns.forEach((c, i) => blit(out, cell(c, r), LABEL_W + i * (SIZE[0] + GAP), LABEL_H + j * (SIZE[1] + GAP)));
  });
  return encodePng(out);
}

function refusedCell(words) {
  const img = canvas(SIZE[0], SIZE[1]);
  for (let i = 0; i < img.data.length; i += 4) [20, 20, 24, 255].forEach((v, k) => { img.data[i + k] = v; });
  words.forEach((w, n) => text(img, w, 16, 16 + n * 22));
  return img;
}

function skyScene(skySha) {
  return t448.sessionDoc('hdr-sky-1635', SIZE, {
    cam: t448.camera([0, 3.2, 6.4], [0, 0.3, 0], 42),
    sky: { kind: 'sky@1', params: { environment: { from: skySha, sun_from: { threshold: 10 } } } },
    sun: t448.sun(1, [-35, 40, 0], { shadow: true }),
    floor: t448.matte(0.45),
    mirror: t448.material({ base_color: [1, 1, 1, 1], metallic: 1, roughness: 0.02 }),
    brushed: t448.material({ base_color: [0.95, 0.75, 0.45, 1], metallic: 1, roughness: 0.35 }),
    chalk: t448.matte(0.85),
    ground: t448.box([14, 0.1, 14], [0, -0.05, 0], { material: 'floor' }),
    left: t448.box([1.2, 1.2, 1.2], [-1.5, 0.6, 0], { kind: 'mark.sphere@1', material: 'mirror' }),
    middle: t448.box([1.2, 1.2, 1.2], [0, 0.6, 0], { kind: 'mark.sphere@1', material: 'brushed' }),
    right: t448.box([1.2, 1.2, 1.2], [1.5, 0.6, 0], { kind: 'mark.sphere@1', material: 'chalk' }),
  });
}

function renderSkies(bin, out) {
  const calls = FORMATS.map((name) => {
    const bytes = readFileSync(t1635.fixture(name));
    const at = sha(bytes);
    return t448.view3dCall({ doc: t448.writeJson(out, name, skyScene(at)), look: LOOK, size: SIZE, targets: ['final'], shadows: true, assets: { [at]: t1635.fixture(name) } });
  });
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (run.status !== 0) throw Error(`${bin} run exited ${run.status}: ${run.stderr.slice(-2000)}`);
  const replies = JSON.parse(run.stdout.split('\n')[0]).replies;
  return FORMATS.map((name, i) => {
    const reply = replies[i];
    const frame = reply.frames?.[0];
    if (reply.code !== undefined || !frame?.final) return { name, refused: reply.code ?? 'no frame', reply: JSON.stringify(reply).slice(0, 600) };
    const png = readFileSync(join(out, `${frame.final}.png`));
    return { name, png, hash: frame.pixel_hash };
  });
}

function exrScene() {
  const items = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [0, 1.6, 6], target: [0, 0.6, 0], fov: 42, near: 0.1, far: 40 } },
    { id: 'ground', kind: 'mark.box@1', name: 'Ground', order: 'a1', params: { size: [14, 0.1, 14], paint: { fill: { role: 'muted' } } }, at: { pos: [0, -0.05, 0] } },
    { id: 'left', kind: 'mark.sphere@1', name: 'Left', order: 'a2', params: { size: [1.2, 1.2, 1.2], paint: { fill: { role: 'ink' } } }, at: { pos: [-1.5, 0.6, 0] } },
    { id: 'glow', kind: 'mark.box@1', name: 'Glow', order: 'a3', params: { size: [1, 1, 1], paint: { fill: { role: 'ink' } } }, at: { pos: [0, 0.5, -0.5], rot: [0, 30, 0] }, material: 'm-glow' },
    { id: 'right', kind: 'mark.sphere@1', name: 'Right', order: 'a4', params: { size: [1.2, 1.2, 1.2], paint: { fill: { role: 'ground' } } }, at: { pos: [1.5, 0.6, 0] } },
    { id: 'm-glow', kind: 'material@1', name: 'Glow', order: 'a5', params: { base_color: [0, 0, 0, 1], emission: [1, 0.55, 0.2], emission_strength: 16 } },
    { id: 'sun', kind: 'light.sun@1', name: 'Sun', order: 'a6', params: { illuminance: 3, color: [1, 0.97, 0.9], shadow: true }, at: { rot: [-40, 30, 0] } },
    { id: 'sky', kind: 'sky@1', name: 'Sky', order: 'z1', params: { ambient_top: [0.25, 0.3, 0.4], ambient_low: [0.05, 0.05, 0.05] } },
  ];
  return {
    format: 1, id: 'exr-layers-1635', profile: 'scene', title: 'EXR layers', description: 'Two spheres and a glowing cube of radiance 16 on a ground, for the exr target.',
    size: SIZE, camera: 'cam', transport: { span: '2s' }, requires: { modules: { scene3d: '^1' } },
    items: Object.fromEntries(items.map((i) => [i.id, i])),
  };
}

function layerImages(part) {
  const of = (layer) => new Map([...part.channels].filter(([n]) => n.toLowerCase().startsWith(`${layer}.`)).map(([n, c]) => [n.slice(n.lastIndexOf('.') + 1), c]));
  const n = SIZE[0] * SIZE[1];
  const img = (fn) => {
    const out = canvas(SIZE[0], SIZE[1]);
    for (let i = 0; i < n; i++) fn(i).forEach((v, k) => { out.data[i * 4 + k] = Math.max(0, Math.min(255, Math.round(v))); });
    return out;
  };
  const color = of('color');
  const [r, g, b] = ['R', 'G', 'B'].map((c) => t1635.halves(color.get(c).data));
  const srgb = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  const tone = (v) => srgb(v / (1 + v));
  const depthChannel = [...of('depth').values()][0];
  const z = new Float32Array(depthChannel.data.buffer, depthChannel.data.byteOffset, n);
  const finite = [...z].filter((v) => Number.isFinite(v) && v > 0 && v < 1e6);
  const [near, far] = finite.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity]);
  const normal = of('normal');
  const [nx, ny, nz] = ['X', 'Y', 'Z'].map((c) => t1635.halves(normal.get(c).data));
  const idChannel = [...of('id').values()][0];
  const ids = new Uint32Array(idChannel.data.buffer, idChannel.data.byteOffset, n);
  const hue = (id) => { const h = createHash('sha256').update(String(id)).digest(); return id === 0 ? [0, 0, 0] : [60 + h[0] * 0.75, 60 + h[1] * 0.75, 60 + h[2] * 0.75]; };
  const peak = r.reduce((m, v) => Math.max(m, v), 0);
  return {
    images: {
      color: img((i) => [tone(r[i]), tone(g[i]), tone(b[i]), 255]),
      depth: img((i) => { const v = Number.isFinite(z[i]) && z[i] > 0 && z[i] < 1e6 ? 255 * (1 - (z[i] - near) / (far - near)) : 0; return [v, v, v, 255]; }),
      normal: img((i) => [(nx[i] * 0.5 + 0.5) * 255, (ny[i] * 0.5 + 0.5) * 255, (nz[i] * 0.5 + 0.5) * 255, 255]),
      id: img((i) => [...hue(ids[i]), 255]),
    },
    facts: {
      compression: part.compression,
      channels: [...part.channels].map(([name, c]) => `${name}:${c.dtype}`),
      color_peak_r: peak,
      depth_range: [near, far],
      ids: [...new Set(ids)].sort((a, b) => a - b),
    },
  };
}

it("takes #1635's sky stills on main and on this branch", () => {
  if (!BINS.main) throw Error('DEEP_1635_MAIN_BIN names main\'s deep-gpu');
  const load = [loadavg()[0]];
  const out = mkdtempSync(join(tmpdir(), 'deep-1635-shots-'));
  try {
    const shots = Object.fromEntries(Object.entries(BINS).map(([side, bin]) => [side, renderSkies(bin, out)]));
    const cell = (side, name) => {
      const s = shots[side].find((x) => x.name === name);
      return s.refused ? refusedCell(['not read', String(s.refused).slice(0, 34)]) : decodePng(s.png);
    };
    writeFileSync(join(HERE, 'skies-main-vs-branch.png'), sheet(['main', 'branch'], FORMATS, (side, name) => cell(side, name)));
    for (const s of shots.branch) if (!s.refused) writeFileSync(join(HERE, `branch-${s.name.replace('.', '-')}.png`), s.png);
    load.push(loadavg()[0]);
    const record = Object.fromEntries(Object.entries(shots).map(([side, list]) => [side, list.map(({ png, ...rest }) => ({ ...rest, png_sha256: png ? sha(png) : null }))]));
    writeFileSync(join(HERE, 'skies.json'), `${JSON.stringify({ ...record, load_1m: load.map((l) => Number(l.toFixed(1))) }, null, 1)}\n`);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}, 3_600_000);

it("takes #1635's exr layers", () => {
  const load = [loadavg()[0]];
  const dir = mkdtempSync(join(tmpdir(), 'deep-1635-exr-'));
  try {
    const exr = join(dir, 'layers.exr');
    const calls = [
      t501.present(t501.DOC.a, exrScene()),
      { call: 'export', doc: t501.DOC.a, out: exr, range: { still: { t: '0s' } }, size: SIZE, video: { codec: 'exr' }, readback: true },
    ];
    const run = spawnSync(SHOW, ['run'], { cwd: dir, input: `${JSON.stringify(t501.scenario(join(dir, 'evidence'), calls))}\n`, encoding: 'utf8', maxBuffer: 1 << 29, timeout: 1_800_000, killSignal: 'SIGKILL' });
    if (run.status !== 0) throw Error(`deep-show run exited ${run.status}: ${run.stderr.slice(-2000)}`);
    const [shown, exported] = JSON.parse(run.stdout.split('\n')[0]).replies;
    if (shown.outcome !== 'presented' || exported.outcome !== 'exported') throw Error(`${JSON.stringify(shown).slice(0, 800)} ${JSON.stringify(exported).slice(0, 800)}`);
    const [part] = t1635.readExr(exr, dir);
    const { images, facts } = layerImages(part);
    writeFileSync(join(HERE, 'exr-layers.png'), sheet(['color', 'depth', 'normal', 'id'], [''], (layer) => images[layer]));
    load.push(loadavg()[0]);
    writeFileSync(join(HERE, 'exr-layers.json'), `${JSON.stringify({ ...facts, exr_sha256: sha(readFileSync(exr)), readback: exported.readback?.layers ?? null, load_1m: load.map((l) => Number(l.toFixed(1))) }, null, 1)}\n`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 3_600_000);
