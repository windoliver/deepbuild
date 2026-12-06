import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, inflateSync, zstdDecompressSync } from 'node:zlib';
import { afterAll, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const DEBUG = join(REPO, 'target', 'debug');
const FIXTURES = join(REPO, 'packages', 'jobs', 'import', 'fixtures', '2388');
const t806 = await import(join(REPO, 'tests', 'acceptance', '806', 'helpers.ts'));
const { decodePng, encodePng } = await import(join(REPO, 'packages', 'jobs', 'import', 'tilemap', 'png.mjs'));
const { t26, t393 } = t806;
const SESSION = t806.uuidOf('import-2388');
const DOC = t393.DOC.a;
const GREY = [128, 128, 128, 255];
const GAP = 16;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const fixture = (name) => readFileSync(join(FIXTURES, name));
afterAll(() => t806.cleanup(), 60_000);

const SCENES = [
  { map: 'forms.tmx', images: ['tiles.png'], what: 'six stored forms, each layer shown alone', each: true },
  { map: 'chunks.tmx', images: ['tiles.png'], what: 'chunks of a map of no fixed size, one at (-16, -16)' },
  { map: 'order-stone-first.tmx', images: ['stone.png', 'grass.png'], what: 'two tile sets, the stone one keyed ff00ff' },
  { map: 'stagger-odd.tmx', images: ['iso.png'], what: 'staggered, odd rows shifted, cells flipped' },
  { map: 'hex-pointy.tmx', images: ['hex60.png'], what: 'hexagonal, pointy, odd rows shifted' },
  { map: 'tall-iso.tmx', images: ['wall.png'], what: 'isometric, 64 x 64 walls on 64 x 32 cells' },
  { map: 'flame.tmx', images: ['tiles.png'], what: 'an animated tile at 0, 0.25, 0.35 and 0.75 s', times: [0, 0.25, 0.35, 0.75] },
];

const attrs = (s) => Object.fromEntries([...s.matchAll(/([a-z]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));

function gidsOf(data, body) {
  if (data.encoding === 'csv') return body.trim().split(/[\s,]+/).map(Number);
  if (data.encoding === 'base64') {
    const raw = Buffer.from(body.trim(), 'base64');
    const bytes = { gzip: gunzipSync, zlib: inflateSync, zstd: zstdDecompressSync }[data.compression]?.(raw) ?? raw;
    return Array.from({ length: bytes.length / 4 }, (_, i) => bytes.readUInt32LE(i * 4));
  }
  return [...body.matchAll(/<tile(?: gid="(\d+)")?\s*\/>/g)].map(([, g]) => Number(g ?? 0));
}

function tiledMap(xml) {
  const map = attrs(xml.match(/<map [^>]*>/)[0]);
  const sets = [...xml.matchAll(/<tileset ([^>]*)>([\s\S]*?)<\/tileset>/g)].map(([, a, body]) => {
    const t = attrs(a);
    const image = attrs(body.match(/<image [^>]*>/)[0]);
    const frames = new Map([...body.matchAll(/<tile id="(\d+)">\s*<animation>([\s\S]*?)<\/animation>/g)]
      .map(([, id, f]) => [Number(id), [...f.matchAll(/tileid="(\d+)" duration="(\d+)"/g)].map(([, k, ms]) => ({ k: Number(k), ms: Number(ms) }))]));
    const decoded = decodePng(fixture(image.source));
    if (image.trans) {
      const key = [0, 2, 4].map((i) => Number.parseInt(image.trans.slice(i, i + 2), 16));
      for (let p = 0; p < decoded.data.length; p += 4) if (key.every((c, i) => decoded.data[p + i] === c)) decoded.data[p + 3] = 0;
    }
    return { first: Number(t.firstgid), w: Number(t.tilewidth), h: Number(t.tileheight), columns: Number(t.columns), image: decoded, frames };
  });
  const layers = [...xml.matchAll(/<layer ([^>]*)>\s*<data([^>]*)>([\s\S]*?)<\/data>/g)].map(([, a, d, body]) => {
    const data = attrs(d);
    const width = Number(attrs(a).width);
    const chunks = [...body.matchAll(/<chunk ([^>]*)>([\s\S]*?)<\/chunk>/g)].map(([, c, inner]) => ({ ...attrs(c), inner }));
    const parts = chunks.length ? chunks.map((c) => ({ x: Number(c.x), y: Number(c.y), w: Number(c.width), body: c.inner })) : [{ x: 0, y: 0, w: width, body }];
    const cells = parts.flatMap((p) => gidsOf(data, p.body).map((raw, i) => ({ col: p.x + (i % p.w), row: p.y + Math.floor(i / p.w), raw }))).filter((c) => c.raw & 0x0fffffff);
    return { name: attrs(a).name, cells };
  });
  return { orientation: map.orientation, width: Number(map.width), height: Number(map.height), infinite: map.infinite === '1', tw: Number(map.tilewidth), th: Number(map.tileheight), side: Number(map.hexsidelength ?? 0), odd: map.staggerindex !== 'even', sets, layers };
}

function placed(m, col, row) {
  const shifted = m.odd ? Math.abs(row % 2) === 1 : Math.abs(row % 2) === 0;
  if (m.orientation === 'isometric') return [(col - row) * m.tw / 2 - m.tw / 2, (col + row) * m.th / 2 + m.th];
  if (m.orientation === 'staggered') return [col * m.tw + (shifted ? m.tw / 2 : 0), row * m.th / 2 + m.th];
  if (m.orientation === 'hexagonal') return [col * m.tw + (shifted ? m.tw / 2 : 0), row * ((m.th + m.side) / 2) + m.th];
  return [col * m.tw, (row + 1) * m.th];
}

function tiledPicture(m, only, t) {
  const draws = m.layers.filter((l) => !only || l.name === only).flatMap((l) => l.cells.map((c) => {
    const gid = c.raw & 0x0fffffff;
    const set = m.sets.filter((s) => s.first <= gid).at(-1);
    let k = gid - set.first;
    const frames = set.frames.get(k);
    if (frames) {
      let left = (t * 1000) % frames.reduce((n, f) => n + f.ms, 0);
      k = frames.find((f) => (left -= f.ms) < 0).k;
    }
    const [x, bottom] = placed(m, c.col, c.row);
    return { set, k, raw: c.raw, x, y: bottom - set.h, depth: m.orientation === 'isometric' ? c.col + c.row : c.row };
  })).sort((a, b) => a.depth - b.depth);
  const boxes = draws.map((d) => [d.x, d.y, d.x + d.set.w, d.y + d.set.h]);
  if (!m.infinite) for (let row = 0; row < m.height; row++) for (let col = 0; col < m.width; col++) {
    const [x, bottom] = placed(m, col, row);
    boxes.push([x, bottom - m.th, x + m.tw, bottom]);
  }
  const x0 = Math.min(...boxes.map((b) => b[0]));
  const y0 = Math.min(...boxes.map((b) => b[1]));
  const W = Math.max(...boxes.map((b) => b[2])) - x0;
  const H = Math.max(...boxes.map((b) => b[3])) - y0;
  const rgba = new Float64Array(W * H * 4).fill(255);
  for (const { set, k, raw, x, y } of draws) {
    const [ox, oy] = [(k % set.columns) * set.w, Math.floor(k / set.columns) * set.h];
    for (let py = 0; py < set.h; py++) for (let px = 0; px < set.w; px++) {
      const [fx, fy] = [raw & 0x80000000 ? set.w - 1 - px : px, raw & 0x40000000 ? set.h - 1 - py : py];
      const [sx, sy] = raw & 0x20000000 ? [fy, fx] : [fx, fy];
      const p = ((oy + sy) * set.image.width + ox + sx) * 4;
      const q = ((y - y0 + py) * W + x - x0 + px) * 4;
      const a = set.image.data[p + 3] / 255;
      for (let c = 0; c < 4; c++) rgba[q + c] = (c === 3 ? 255 : set.image.data[p + c]) * a + rgba[q + c] * (1 - a);
    }
  }
  return { width: W, height: H, data: Uint8Array.from(rgba, Math.round) };
}

function differing(got, want) {
  if (got.width !== want.width || got.height !== want.height) return `${got.width} x ${got.height} against ${want.width} x ${want.height}`;
  let n = 0;
  for (let i = 0; i < want.width * want.height; i++) if ([0, 1, 2].some((c) => Math.abs(got.data[i * 4 + c] - want.data[i * 4 + c]) > 2)) n++;
  return n;
}

function shown(fragment, only) {
  const items = Object.fromEntries(Object.entries(fragment.items).filter(([k]) => !only || k === only).map(([k, { layer, ...item }]) => [k, item]));
  const { layers, budget, id, ...rest } = fragment;
  return { ...rest, profile: 'film', title: `${fragment.title}`.slice(0, 120), items };
}

function stills(fragment, atlas, only, times) {
  const work = mkdtempSync(join(tmpdir(), 'deep-2388-still-'));
  try {
    const evidence = join(work, 'evidence');
    mkdirSync(join(evidence, sha(atlas).slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha(atlas).slice(0, 2), sha(atlas).slice(2)), atlas);
    const document = shown(fragment, only);
    const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3000 }];
    const calls = [
      { call: 'deep show', peer: { pid: 3002, start: 3000 }, doc: DOC, document, include: ['issues'] },
      ...times.map((t, i) => ({ call: 'export', doc: DOC, out: join(work, `still-${i}`), video: { codec: 'png_seq' }, size: document.size, frame_rate: [30, 1], track: [], range: { still: { t: `${t}s` } } })),
    ];
    const scenario = { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
    const r = spawnSync(join(DEBUG, 'deep-show'), ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    const replies = JSON.parse(r.stdout.trim().split('\n').at(-1)).replies;
    if (replies.map((x) => x.outcome).join() !== ['presented', ...times.map(() => 'exported')].join()) throw Error(`${fragment.title}: ${JSON.stringify(replies).slice(0, 1200)}`);
    return times.map((t, i) => ({ t, picture: decodePng(readFileSync(join(work, `still-${i}`, readdirSync(join(work, `still-${i}`)).find((n) => n.endsWith('.png'))))), frame: replies[i + 1].receipt?.frame_hashes?.[0], issues: replies[0].issues?.length ?? 0 }));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function imported(dir, scene) {
  const code = `const m=await import(${JSON.stringify(join(dir, 'tilemap/tilemap.mjs'))});const fs=await import('node:fs');`
    + `const f=(n)=>fs.readFileSync(${JSON.stringify(FIXTURES)}+'/'+n);`
    + `try{const o=m.importTilemap({from:'tilemap',images:${JSON.stringify(scene.images)}},f(${JSON.stringify(scene.map)}),${JSON.stringify(scene.images)}.map(f));`
    + 'process.stdout.write(JSON.stringify({fragment:o.fragment.toString(),atlas:o.atlas.toString("base64")}))}'
    + 'catch(e){process.stdout.write(JSON.stringify({refused:{code:e.code??e.refusal?.code??null,message:e.message}}))}';
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, DEEP_2388_PLANT: '' } });
  const out = JSON.parse(r.stdout || JSON.stringify({ refused: { code: null, message: r.stderr.trim().split('\n').at(-1) } }));
  return out.refused ? out : { fragment: JSON.parse(out.fragment), atlas: Buffer.from(out.atlas, 'base64') };
}

function mainImporter() {
  const dir = mkdtempSync(join(tmpdir(), 'deep-2388-main-'));
  const tar = spawnSync('git', ['-C', REPO, 'archive', 'origin/main', 'packages/jobs/import'], { maxBuffer: 1 << 28 });
  spawnSync('tar', ['-x', '-C', dir], { input: tar.stdout });
  const rev = spawnSync('git', ['-C', REPO, 'rev-parse', '--short=9', 'origin/main'], { encoding: 'utf8' }).stdout.trim();
  return { dir: join(dir, 'packages', 'jobs', 'import'), rev };
}

function caption(lines, width) {
  const items = Object.fromEntries(lines.map((text, k) => [`l${k}`, {
    id: `l${k}`, kind: 'text@1', layer: 'main', name: `l${k}`, order: `a${k}`, at: { pos: [12, 10 + 22 * k, 0] },
    params: { font: 'body', paint: { fill: { role: 'ink' } }, text, size: 14 },
  }]));
  const work = mkdtempSync(join(tmpdir(), 'deep-2388-caption-'));
  try {
    const doc = { format: 1, id: 'caption', profile: 'figure', title: '#2388 caption', description: "#2388's evidence caption.", size: [width, 20 + 22 * lines.length], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items };
    const out = join(work, 'c.png');
    const r = spawnSync(join(DEBUG, 'deep-canvas-render'), ['render'], { input: `${JSON.stringify({ out, doc, look: 'clean', view: { zoom: 1, theme: 'light' } })}\n`, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (JSON.parse(r.stdout.split('\n')[0]).ok !== true) throw Error(`caption: ${r.stdout.slice(0, 600)}`);
    return decodePng(readFileSync(out));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function blit(into, from, x0, y0, zoom = 1) {
  for (let y = 0; y < from.height * zoom; y++) for (let x = 0; x < from.width * zoom; x++) {
    const p = (Math.floor(y / zoom) * from.width + Math.floor(x / zoom)) * 4;
    into.data.set(from.data.subarray(p, p + 4), ((y0 + y) * into.width + x0 + x) * 4);
  }
}

function sheet(rows) {
  const width = Math.max(...rows.map((r) => r.pictures.reduce((n, p) => n + p.width * r.zoom + GAP, -GAP)));
  const strips = rows.map((r) => caption(r.lines, width));
  const height = rows.reduce((n, r, i) => n + Math.max(...r.pictures.map((p) => p.height * r.zoom)) + strips[i].height + 2 * GAP, 0);
  const image = { width, height, data: new Uint8Array(width * height * 4) };
  for (let p = 0; p < image.data.length; p += 4) image.data.set(GREY, p);
  let y = 0;
  rows.forEach((r, i) => {
    let x = 0;
    for (const p of r.pictures) {
      blit(image, p, x, y, r.zoom);
      x += p.width * r.zoom + GAP;
    }
    y += Math.max(...r.pictures.map((p) => p.height * r.zoom)) + GAP;
    blit(image, strips[i], 0, y);
    y += strips[i].height + GAP;
  });
  return encodePng(image);
}

const blank = (w, h) => ({ width: w, height: h, data: new Uint8Array(w * h * 4).fill(0) });
const zoomFor = (p, n) => Math.max(1, Math.floor(Math.min(1920 / n / p.width, 320 / p.height)));

function compare(scene, main) {
  const m = tiledMap(fixture(scene.map).toString('utf8'));
  const right = imported(join(REPO, 'packages', 'jobs', 'import'), scene);
  if (right.refused) throw Error(`${scene.map}: this branch refused it: ${right.refused.message}`);
  const before = imported(main.dir, scene);
  const times = scene.times ?? [0];
  const parts = scene.each ? m.layers.map((l) => l.name) : [undefined];
  const after = parts.flatMap((only) => stills(right.fragment, right.atlas, only, times).map((s) => {
    const want = tiledPicture(m, only, s.t);
    return { layer: only, t: s.t, frame: s.frame, issues: s.issues, picture: s.picture, want, off: differing(s.picture, want) };
  }));
  const mainStill = before.refused ? undefined : stills(before.fragment, before.atlas, undefined, [times[0]])[0];
  const mainOff = mainStill && differing(mainStill.picture, tiledPicture(m, scene.each ? m.layers[0].name : undefined, times[0]));
  const pictures = scene.each ? after.map((a) => a.picture) : scene.times ? after.flatMap((a) => [a.picture, a.want]) : [after[0].picture, after[0].want, mainStill?.picture ?? blank(after[0].picture.width, after[0].picture.height)];
  const named = (a) => [a.layer, scene.times ? `t ${a.t} s` : undefined].filter(Boolean).join(', ');
  const total = (a) => (a.want.width * a.want.height).toLocaleString('en-US');
  const lines = [
    `${scene.map}: ${scene.what}.`,
    ...(scene.times ? ["Each pair: deep-show's export at that time, then the map decoded on its own by Tiled's rules. deep-show draws an animated row's first frame at every time (#4925)."] : []),
    ...(scene.each || scene.times
      ? [after.map((a) => `${named(a)}: ${typeof a.off === 'number' ? a.off.toLocaleString('en-US') : a.off} of ${total(a)} differ`).join('; ')]
      : [`This branch (left): ${after[0].off.toLocaleString('en-US')} of ${total(after[0])} pixels differ from the map placed by Tiled's own rules, decoded on its own (middle).`]),
    before.refused
      ? `main's importer (${main.rev}): refused, ${before.refused.message}`.slice(0, 230)
      : `main's importer (${main.rev}): imported; ${typeof mainOff === 'number' ? mainOff.toLocaleString('en-US') : mainOff} pixels differ from the Tiled placement${scene.each || scene.times ? '' : ' (right)'}.`,
  ];
  return {
    row: { pictures, zoom: zoomFor(pictures[0], pictures.length), lines },
    record: {
      map: scene.map,
      after: after.map((a) => ({ layer: a.layer ?? null, t: a.t, pixels: a.want.width * a.want.height, pixels_differing: a.off, issues: a.issues, frame: a.frame })),
      main: before.refused ? { refused: before.refused } : { pixels_differing: mainOff, frame: mainStill.frame },
    },
    fragment: right.fragment,
  };
}

function withoutHome(picture) {
  const [x0, y0, x1, y1] = [560, 174, picture.width, 204];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) picture.data.set(GREY, (y * picture.width + x) * 4);
  return picture;
}

function composed(fragments) {
  const items = {};
  const assets = {};
  let [x, y, row] = [24, 40, 0];
  fragments.forEach(({ map, fragment, only }, k) => {
    const [w, h] = fragment.size;
    if (x + w > 1256) [x, y, row] = [24, y + row + 48, 0];
    for (const [id, { layer, ...item }] of Object.entries(fragment.items)) {
      if (only && id !== only) continue;
      const [px, py] = item.at.pos;
      items[`m${k}-${id}`] = { ...item, id: `m${k}-${id}`, name: `m${k}-${id}`, order: `a${k}`, at: { ...item.at, pos: [px + x, py + y, 0] } };
    }
    items[`t${k}`] = { id: `t${k}`, kind: 'text@1', name: `t${k}`, order: `b${10 + k}`, at: { pos: [x, y - 26, 0] }, params: { font: 'body', paint: { fill: { role: 'ink' } }, text: map, size: 14 } };
    Object.assign(assets, fragment.assets);
    x += Math.max(w, 140) + 32;
    row = Math.max(row, h);
  });
  return { format: 1, profile: 'film', title: 'Tile maps imported by tilemap-import 1.1.0', description: 'Each layout #2388 adds, imported by a deep_job run.', size: [1280, y + row + 24], items, assets };
}

async function appShot(out) {
  const { tmp, home } = t806.makeHome();
  const world = new t806.World(join(tmp, 'world.json'), { names: { [SESSION]: 'Claude Code: import the tile maps' }, panels: t393.PANELS, docs: { [DOC]: { panel: 'main' } } });
  const hub = await t806.startHub(home, { world: world.path });
  const version = JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')).version;
  writeFileSync(join(t26.rootOf(home), 'setup-finished.json'), JSON.stringify({ version }));
  const work = t26.makeWorktree(join(tmp, 'work'));
  const installed = await t26.deep(home, ['install', join(REPO, 'packages/jobs/import')]);
  if (installed.code !== 0) throw Error(`deep install: ${installed.stderr.slice(-800)}`);
  const stand = t806.Stand.start(home, work.path, 'claude-code', SESSION);
  await stand.establish(hub);
  await t26.initialize(stand);
  const maps = join(tmp, 'maps');
  mkdirSync(maps);
  const runs = [];
  for (const scene of SCENES) {
    for (const n of [scene.map, ...scene.images]) writeFileSync(join(maps, n), fixture(n));
    const params = { from: 'tilemap', images: Object.fromEntries(scene.images.map((n) => [n, sha(fixture(n))])) };
    const inputs = [{ name: 'file', path: join(maps, scene.map) }, ...scene.images.map((n) => ({ name: 'image', path: join(maps, n) }))];
    const job = await t26.callTool(stand, 'deep_job', { op: 'run', kind: 'import', tool: 'tilemap-import@1.1.0', params: JSON.stringify(params), inputs });
    if (job.value.status !== 'done') throw Error(`deep_job ${scene.map}: ${JSON.stringify(job.value).slice(0, 1200)}`);
    const at = job.value.outputs.fragment.sha256;
    const fragment = JSON.parse(readFileSync(join(t26.rootOf(home), 'evidence', at.slice(0, 2), at.slice(2)), 'utf8'));
    runs.push({ map: scene.map, fragment, only: scene.each ? 'zstd' : undefined, receipt: job.value.receipt ?? null, outputs: Object.fromEntries(Object.entries(job.value.outputs).map(([n, o]) => [n, o.sha256])) });
  }
  await t26.callTool(stand, 'deep_claim', t26.claimArgs());
  const document = composed(runs);
  const show = await t806.deepShow(stand, { doc: DOC, document, t: '0.35s', size: document.size, include: ['issues', 'pixels'] });
  if (show.reply.outcome !== 'presented') throw Error(`deep_show: ${JSON.stringify(show.reply).slice(0, 1200)}`);
  const list = join(tmp, 'windows');
  const swift = spawnSync('swiftc', ['-O', '-module-cache-path', join(tmp, 'swift-cache'), join(REPO, 'docs', 'evidence', '515', 'windows.swift'), '-o', list], { encoding: 'utf8' });
  if (swift.status !== 0) throw Error(`swiftc: ${swift.stderr}`);
  const app = spawn(join(DEBUG, 'deep-app'), [], { cwd: REPO, env: t26.childEnv(home, { DEEP_APP_APPEARANCE: 'light' }), stdio: ['ignore', 'ignore', 'ignore'] });
  t806.own(app.pid);
  try {
    await t806.sleep(15_000);
    const opened = await t26.deep(home, ['open', `session/${SESSION}`]);
    if (opened.code !== 0) throw Error(`deep open: ${opened.stderr}`);
    await t806.sleep(8_000);
    const windows = JSON.parse(spawnSync(list, [String(app.pid)], { encoding: 'utf8' }).stdout);
    const main = windows.filter((w) => w.onscreen).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (!main) throw Error(`deep-app has no window on screen: ${JSON.stringify(windows)}`);
    const raw = join(tmp, 'window.png');
    spawnSync('/usr/sbin/screencapture', ['-x', '-o', `-l${main.id}`, raw]);
    writeFileSync(out, encodePng(withoutHome(decodePng(readFileSync(raw)))));
  } finally {
    app.kill('SIGTERM');
  }
  return { jobs: runs.map(({ map, receipt, outputs }) => ({ map, receipt, outputs })), show: { outcome: show.reply.outcome, rev: show.reply.rev, issues: show.reply.issues, snapshots: show.reply.snapshots?.map((s) => s.sha256), batches: show.reply.batches } };
}

it("takes #2388's stills", () => {
  const load = loadavg()[0];
  const main = mainImporter();
  const compared = SCENES.map((s) => compare(s, main));
  writeFileSync(join(HERE, 'layouts-compared.png'), sheet(compared.map((c) => c.row)));
  writeFileSync(join(HERE, 'stills.json'), `${JSON.stringify({ main: main.rev, stills: compared.map((c) => c.record), load_1m: Number(load.toFixed(1)) }, null, 1)}\n`);
  for (const f of ['layouts-compared.png', 'stills.json']) console.log(`${f}  ${sha(readFileSync(join(HERE, f)))}`);
}, 900_000);

it("takes #2388's app shot", async () => {
  const load = [loadavg()[0]];
  const app = await appShot(join(HERE, 'app-imported-maps.png'));
  load.push(loadavg()[0]);
  writeFileSync(join(HERE, 'app.json'), `${JSON.stringify({ ...app, load_1m: load.map((l) => Number(l.toFixed(1))) }, null, 1)}\n`);
  for (const f of ['app-imported-maps.png', 'app.json']) console.log(`${f}  ${sha(readFileSync(join(HERE, f)))}`);
}, 900_000);
