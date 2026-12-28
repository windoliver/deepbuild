import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const DEBUG = join(REPO, 'target', 'debug');
const FIXTURES = join(REPO, 'packages', 'jobs', 'import', 'fixtures');
const t806 = await import(join(REPO, 'tests', 'acceptance', '806', 'helpers.ts'));
const { decodePng, encodePng } = await import(join(REPO, 'packages', 'jobs', 'import', 'tilemap', 'png.mjs'));
const { t26, t393 } = t806;
const SESSION = t806.uuidOf('import-515');
const DOC = t393.DOC.a;
const FIRST_FLIPPED = [13, 5];
const ZOOM = 8;
const CROP = 5;
const GREY = [128, 128, 128, 255];
const sha = (b) => createHash('sha256').update(b).digest('hex');
const fixture = (name) => readFileSync(join(FIXTURES, name));
const IMAGES = { 'ground.png': fixture('ground.png'), 'props.png': fixture('props.png') };
afterAll(() => t806.cleanup(), 60_000);

function shown(fragment) {
  const items = Object.fromEntries(Object.entries(fragment.items).map(([k, { layer, ...item }]) => [k, item]));
  const { layers, budget, id, ...rest } = fragment;
  return { ...rest, profile: 'film', title: 'Dungeon floor, imported from flips.tmx', items };
}

function expected() {
  const xml = fixture('flips.tmx').toString('utf8');
  const sets = [...xml.matchAll(/<tileset firstgid="(\d+)"[^>]*columns="(\d+)">\s*<image source="([^"]+)"/g)]
    .map(([, first, columns, source]) => ({ first: Number(first), columns: Number(columns), image: decodePng(fixture(source)) }));
  const layers = [...xml.matchAll(/<layer [^>]*width="(\d+)"[^>]*>\s*<data encoding="csv">([\s\S]*?)<\/data>/g)]
    .map(([, width, data]) => ({ width: Number(width), gids: data.trim().split(/[\s,]+/).map(Number) }));
  const [W, H] = [640, 480];
  const rgba = new Float64Array(W * H * 4);
  for (const { width, gids } of layers) gids.forEach((raw, i) => {
    const gid = raw & 0x0fffffff;
    if (!gid) return;
    const set = sets.filter((s) => s.first <= gid).at(-1);
    const k = gid - set.first;
    const [ox, oy, cx, cy] = [(k % set.columns) * 16, Math.floor(k / set.columns) * 16, (i % width) * 16, Math.floor(i / width) * 16];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const [fx, fy] = [raw & 0x80000000 ? 15 - x : x, raw & 0x40000000 ? 15 - y : y];
      const [sx, sy] = raw & 0x20000000 ? [fy, fx] : [fx, fy];
      const p = ((oy + sy) * set.image.width + ox + sx) * 4;
      const q = ((cy + y) * W + cx + x) * 4;
      const a = set.image.data[p + 3] / 255;
      for (let c = 0; c < 4; c++) rgba[q + c] = (c === 3 ? 255 : set.image.data[p + c]) * a + rgba[q + c] * (1 - a);
    }
  });
  return { width: W, height: H, data: Uint8Array.from(rgba, Math.round) };
}

function differing(got, want) {
  let n = 0;
  for (let i = 0; i < want.width * want.height; i++) {
    if ([0, 1, 2].some((c) => Math.abs(got.data[i * 4 + c] - want.data[i * 4 + c]) > 2)) n++;
  }
  return n;
}

function still(bin, fragment, atlas, plant) {
  const work = mkdtempSync(join(tmpdir(), 'deep-515-still-'));
  try {
    const evidence = join(work, 'evidence');
    mkdirSync(join(evidence, sha(atlas).slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha(atlas).slice(0, 2), sha(atlas).slice(2)), atlas);
    const document = shown(fragment);
    const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3000 }];
    const calls = [
      { call: 'deep show', peer: { pid: 3002, start: 3000 }, doc: DOC, document, include: ['issues'] },
      { call: 'export', doc: DOC, out: join(work, 'still'), video: { codec: 'png_seq' }, size: document.size, frame_rate: [30, 1], track: [], range: { still: { t: '0s' } } },
    ];
    const scenario = { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
    const r = spawnSync(bin, ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    const replies = JSON.parse(r.stdout.trim().split('\n').at(-1)).replies;
    if (replies.map((x) => x.outcome).join() !== 'presented,exported') throw Error(`${plant ?? bin}: ${JSON.stringify(replies).slice(0, 1200)}`);
    return { picture: decodePng(readFileSync(join(work, 'still', '000000.png'))), replies: replies.map((x) => ({ outcome: x.outcome, issues: x.issues?.length ?? 0, frame: x.receipt?.frame_hashes?.[0] })) };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function imported(plant) {
  const env = { ...process.env, DEEP_515_PLANT: plant ?? '' };
  const code = `const m=await import(${JSON.stringify(join(REPO, 'packages/jobs/import/tilemap/tilemap.mjs'))});const fs=await import('node:fs');`
    + `const f=(n)=>fs.readFileSync(${JSON.stringify(FIXTURES)}+'/'+n);const o=m.importTilemap({from:'tilemap',images:['ground.png','props.png']},f('flips.tmx'),[f('ground.png'),f('props.png')]);`
    + 'process.stdout.write(JSON.stringify({fragment:o.fragment.toString(),atlas:o.atlas.toString("base64")}))';
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env, encoding: 'utf8', maxBuffer: 1 << 28 });
  const out = JSON.parse(r.stdout);
  return { fragment: JSON.parse(out.fragment), atlas: Buffer.from(out.atlas, 'base64') };
}

function caption(lines, width) {
  const items = Object.fromEntries(lines.map((text, k) => [`l${k}`, {
    id: `l${k}`, kind: 'text@1', layer: 'main', name: `l${k}`, order: `a${k}`, at: { pos: [12, 10 + 22 * k, 0] },
    params: { font: 'body', paint: { fill: { role: 'ink' } }, text, size: 14 },
  }]));
  const work = mkdtempSync(join(tmpdir(), 'deep-515-caption-'));
  try {
    const doc = { format: 1, id: 'caption', profile: 'figure', title: '#515 caption', description: "#515's evidence caption.", size: [width, 20 + 22 * lines.length], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items };
    const out = join(work, 'c.png');
    const r = spawnSync(join(DEBUG, 'deep-canvas-render'), ['render'], { input: `${JSON.stringify({ out, doc, look: 'clean', view: { zoom: 1, theme: 'light' } })}\n`, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (JSON.parse(r.stdout.split('\n')[0]).ok !== true) throw Error(`caption: ${r.stdout.slice(0, 600)}`);
    return decodePng(readFileSync(out));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function blit(into, from, x0, y0, zoom = 1, crop = [0, 0, from.width, from.height]) {
  for (let y = 0; y < crop[3] * zoom; y++) for (let x = 0; x < crop[2] * zoom; x++) {
    const p = ((crop[1] + Math.floor(y / zoom)) * from.width + crop[0] + Math.floor(x / zoom)) * 4;
    into.data.set(from.data.subarray(p, p + 4), ((y0 + y) * into.width + x0 + x) * 4);
  }
}

function compared(sides, want) {
  const GAP = 16;
  const span = CROP * 16;
  const crop = [(FIRST_FLIPPED[0] - 2) * 16, (FIRST_FLIPPED[1] - 2) * 16, span, span];
  const width = sides.length * (640 + GAP) - GAP;
  const strip = caption([
    ...sides.map((s) => `${s.name}: ${s.off.toLocaleString('en-US')} of 307,200 pixels differ from flips.tmx decoded on its own`),
    `Under each: the ${CROP} x ${CROP} cells around ground (13, 5), the map's first flipped cell, at its centre, at ${ZOOM}x.`,
    'Each tile set tile has a black edge on its top and left only, so a flipped or turned cell shows its edge on another side.',
  ], width);
  const height = 480 + GAP + span * ZOOM + GAP + strip.height;
  const image = { width, height, data: new Uint8Array(width * height * 4) };
  for (let p = 0; p < image.data.length; p += 4) image.data.set(GREY, p);
  sides.forEach((s, i) => {
    blit(image, s.picture, i * (640 + GAP), 0);
    blit(image, s.picture, i * (640 + GAP), 480 + GAP, ZOOM, crop);
  });
  blit(image, strip, 0, 480 + GAP + span * ZOOM + GAP);
  return encodePng(image);
}

function withoutHome(picture) {
  const [x0, y0, x1, y1] = [560, 174, picture.width, 204];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) picture.data.set(GREY, (y * picture.width + x) * 4);
  return picture;
}

async function appShot(out) {
  const { tmp, home } = t806.makeHome();
  const world = new t806.World(join(tmp, 'world.json'), { names: { [SESSION]: 'Claude Code: import the dungeon map' }, panels: t393.PANELS, docs: { [DOC]: { panel: 'main' } } });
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
  writeFileSync(join(maps, 'flips.tmx'), fixture('flips.tmx'));
  for (const [name, bytes] of Object.entries(IMAGES)) writeFileSync(join(maps, name), bytes);
  const params = { from: 'tilemap', images: Object.fromEntries(Object.entries(IMAGES).map(([n, b]) => [n, sha(b)])) };
  const inputs = [{ name: 'file', path: join(maps, 'flips.tmx') }, ...Object.keys(IMAGES).map((n) => ({ name: 'image', path: join(maps, n) }))];
  const job = await t26.callTool(stand, 'deep_job', { op: 'run', kind: 'import', tool: 'tilemap-import@1.0.0', params: JSON.stringify(params), inputs });
  if (job.value.status !== 'done') throw Error(`deep_job: ${JSON.stringify(job.value).slice(0, 1200)}`);
  const at = job.value.outputs.fragment.sha256;
  const fragment = JSON.parse(readFileSync(join(t26.rootOf(home), 'evidence', at.slice(0, 2), at.slice(2)), 'utf8'));
  await t26.callTool(stand, 'deep_claim', t26.claimArgs());
  const show = await t806.deepShow(stand, { doc: DOC, document: shown(fragment), t: '0s', size: [640, 480], include: ['issues', 'pixels'] });
  if (show.reply.outcome !== 'presented') throw Error(`deep_show: ${JSON.stringify(show.reply).slice(0, 1200)}`);
  const list = join(tmp, 'windows');
  const swift = spawnSync('swiftc', ['-O', '-module-cache-path', join(tmp, 'swift-cache'), join(HERE, 'windows.swift'), '-o', list], { encoding: 'utf8' });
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
  return { receipt: job.value.receipt ?? null, outputs: Object.fromEntries(Object.entries(job.value.outputs).map(([n, o]) => [n, o.sha256])), show: { outcome: show.reply.outcome, rev: show.reply.rev, issues: show.reply.issues, snapshots: show.reply.snapshots.map((s) => s.sha256), batches: show.reply.batches } };
}

it("takes #515's pictures", async () => {
  const load = [loadavg()[0]];
  const want = expected();
  const right = imported();
  const planted = imported('drops_flip_bits');
  const sides = [
    { name: 'this branch', ...still(join(DEBUG, 'deep-show'), right.fragment, right.atlas) },
    { name: "main's deep-show, this branch's fragment", ...still(process.env.MAIN_DEEP_SHOW, right.fragment, right.atlas) },
    { name: 'the planted importer that drops flip bits', ...still(join(DEBUG, 'deep-show'), planted.fragment, planted.atlas, 'drops_flip_bits') },
  ].map((s) => ({ ...s, off: differing(s.picture, want) }));
  writeFileSync(join(HERE, 'flips-compared.png'), compared(sides, want));
  const app = await appShot(join(HERE, 'app-imported-map.png'));
  load.push(loadavg()[0]);
  const record = { stills: sides.map(({ name, off, replies }) => ({ name, pixels_differing: off, replies })), app, load_1m: load.map((l) => Number(l.toFixed(1))) };
  writeFileSync(join(HERE, 'shoot.json'), `${JSON.stringify(record, null, 1)}\n`);
  for (const f of ['app-imported-map.png', 'flips-compared.png', 'shoot.json']) console.log(`${f}  ${sha(readFileSync(join(HERE, f)))}`);
}, 900_000);
