import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const DEBUG = join(REPO, 'target', 'debug');
const IMPORT = join(REPO, 'packages', 'jobs', 'import');
const FIXTURES = join(IMPORT, 'fixtures');
const OTHER_NODE = process.env.DEEP_6161_OTHER_NODE ?? '';
const t1922 = await import(join(REPO, 'tests', 'acceptance', '1922', 'helpers.ts'));
const t6161 = await import(join(REPO, 'tests', 'acceptance', '6161', 'helpers.ts'));
const t806 = await import(join(REPO, 'tests', 'acceptance', '806', 'helpers.ts'));
const { decodePng, encodePng } = await import(join(IMPORT, 'tilemap', 'png.mjs'));
const { t26, t393 } = t806;
const SESSION = t806.uuidOf('import-6161');
const DOC = t393.DOC.a;
const GREY = [128, 128, 128, 255];
const GAP = 16;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const short = (h) => `${h.slice(0, 8)}…`;
const count = (n) => n.toLocaleString('en-US');
const git = (args) => spawnSync('git', ['-C', REPO, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 }).stdout.trim();
const MAIN = git(['merge-base', 'HEAD', 'origin/main']).slice(0, 10);
const HEAD = git(['rev-parse', '--short=10', 'HEAD']);
afterAll(() => t806.cleanup(), 60_000);

const ATLAS_SCENES = [
  { tool: 'tilemap-import', fixture: 'stagger-odd.tmx' },
  { tool: 'tilemap-import', fixture: 'tall-iso.tmx' },
  { tool: 'tilemap-import', fixture: 'flame.tmx' },
  { tool: 'sprites-import', fixture: 'sheet' },
];

const APP_MAPS = [
  { map: 'forms.tmx', images: ['tiles.png'], only: 'zstd' },
  { map: 'chunks.tmx', images: ['tiles.png'] },
  { map: 'order-stone-first.tmx', images: ['stone.png', 'grass.png'] },
  { map: 'stagger-odd.tmx', images: ['iso.png'] },
  { map: 'hex-pointy.tmx', images: ['hex60.png'] },
  { map: 'tall-iso.tmx', images: ['wall.png'] },
  { map: 'flame.tmx', images: ['tiles.png'] },
];

function redacted(text) {
  const tmps = [...new Set([tmpdir(), realpathSync(tmpdir()), '/private/tmp', '/tmp'])];
  let out = text.split(REPO).join('<checkout>');
  for (const t of tmps) out = out.split(t).join('<tmp>');
  return out.split(homedir()).join('~');
}

function mainImport() {
  const dir = mkdtempSync(join(tmpdir(), 'deep-6161-main-'));
  const tar = spawnSync('git', ['-C', REPO, 'archive', MAIN, 'packages/jobs/import'], { maxBuffer: 1 << 28 });
  spawnSync('tar', ['-x', '-C', dir], { input: tar.stdout });
  return join(dir, 'packages', 'jobs', 'import');
}

async function registrations() {
  const tools = [];
  const fixtures = [];
  const record = {
    registerJobTool: async (kind, tool) => { if (kind === 'import') tools.push(tool); },
    registerJob: async (kind, d) => { if (kind === 'import') fixtures.push(...(d.qualification?.fixtures ?? [])); },
  };
  const deep = new Proxy(record, { get: (r, name) => (name === 'then' ? undefined : r[name] ?? (async () => undefined)) });
  await (await import(pathToFileURL(join(IMPORT, 'index.ts')).href)).default(deep);
  return { tools, fixtures };
}

const base64Of = (f) => (typeof f === 'string' ? Buffer.from(f, 'utf8').toString('base64') : f.base64);

function atlasAssets(value, found = new Set()) {
  if (Array.isArray(value)) for (const v of value) atlasAssets(v, found);
  else if (value && typeof value === 'object') {
    if (typeof value.atlas?.asset === 'string') found.add(value.atlas.asset);
    for (const v of Object.values(value)) atlasAssets(v, found);
  }
  return [...found].sort();
}

function written(folder, tool, fixture, node) {
  const dir = join(folder, tool.run.dir);
  const inputs = Object.fromEntries(Object.entries(fixture.inputs).map(([n, f]) => [n, Array.isArray(f) ? f.map(base64Of) : base64Of(f)]));
  const r = spawnSync(node, [join(dir, tool.run.entry)], {
    cwd: dir, input: JSON.stringify({ params: fixture.params, inputs }), encoding: 'utf8', maxBuffer: 1 << 30, env: { PATH: '/usr/bin:/bin', HOME: dir },
  });
  const answer = JSON.parse(r.stdout.trim().split('\n').at(-1));
  if (!answer.outputs?.atlas) throw Error(`${tool.tool} at ${fixture.name}: ${r.stdout.slice(0, 600)} ${r.stderr.slice(-600)}`);
  const atlas = Buffer.from(answer.outputs.atlas, 'base64');
  const fragment = JSON.parse(Buffer.from(answer.outputs.fragment, 'base64').toString('utf8'));
  return { tool: tool.tool, atlas, fragment, asset: atlasAssets(fragment).join(', '), picture: decodePng(atlas) };
}

function shown(fragment) {
  const items = Object.fromEntries(Object.entries(fragment.items).map(([k, { layer, ...item }]) => [k, item]));
  const { layers, budget, id, ...rest } = fragment;
  return { ...rest, profile: 'film', title: `${fragment.title}`.slice(0, 120), items };
}

function drawn(fragment, atlas, t) {
  const work = mkdtempSync(join(tmpdir(), 'deep-6161-still-'));
  try {
    const evidence = join(work, 'evidence');
    mkdirSync(join(evidence, sha(atlas).slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha(atlas).slice(0, 2), sha(atlas).slice(2)), atlas);
    const document = shown(fragment);
    const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3000 }];
    const calls = [
      { call: 'deep show', peer: { pid: 3002, start: 3000 }, doc: DOC, document, include: ['issues'] },
      { call: 'export', doc: DOC, out: join(work, 'still'), video: { codec: 'png_seq' }, size: document.size, frame_rate: [30, 1], track: [], range: { still: { t: `${t}s` } } },
    ];
    const scenario = { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
    const r = spawnSync(join(DEBUG, 'deep-show'), ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    const replies = JSON.parse(r.stdout.trim().split('\n').at(-1)).replies;
    if (replies.map((x) => x.outcome).join() !== 'presented,exported') throw Error(`${fragment.title}: ${JSON.stringify(replies).slice(0, 1200)}`);
    const dir = join(work, 'still');
    return { picture: decodePng(readFileSync(join(dir, readdirSync(dir).find((n) => n.endsWith('.png'))))), frame: replies[1].receipt?.frame_hashes?.[0], issues: replies[0].issues?.length ?? 0 };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function strip(lines, width) {
  const step = (l) => (l.size ?? 14) + 8;
  let y = 10;
  const items = {};
  lines.forEach((l, k) => {
    items[`l${k}`] = {
      id: `l${k}`, kind: 'text@1', layer: 'main', name: `l${k}`, order: `a${k}`, at: { pos: [12, y, 0] },
      params: { font: l.font ?? 'body', paint: { fill: { role: 'ink' } }, text: l.text, size: l.size ?? 14 },
    };
    y += step(l);
  });
  const work = mkdtempSync(join(tmpdir(), 'deep-6161-strip-'));
  try {
    const doc = { format: 1, id: 'strip', profile: 'figure', title: '#6161 strip', description: "#6161's evidence text.", size: [width, y + 10], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items };
    const out = join(work, 's.png');
    const r = spawnSync(join(DEBUG, 'deep-canvas-render'), ['render'], { input: `${JSON.stringify({ out, doc, look: 'clean', view: { zoom: 1, theme: 'light' } })}\n`, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (JSON.parse(r.stdout.split('\n')[0]).ok !== true) throw Error(`strip: ${r.stdout.slice(0, 600)}`);
    return decodePng(readFileSync(out));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function blit(into, from, x0, y0, zoom = 1) {
  for (let y = 0; y < from.height * zoom; y++) for (let x = 0; x < from.width * zoom; x++) {
    const p = (Math.floor(y / zoom) * from.width + Math.floor(x / zoom)) * 4;
    const a = from.data[p + 3] / 255;
    const q = ((y0 + y) * into.width + x0 + x) * 4;
    for (let c = 0; c < 3; c++) into.data[q + c] = Math.round(from.data[p + c] * a + into.data[q + c] * (1 - a));
    into.data[q + 3] = 255;
  }
}

function sheet(rows) {
  const width = Math.max(1280, ...rows.map((r) => r.pictures.reduce((n, p) => n + p.width * r.zoom + GAP, GAP)));
  const strips = rows.map((r) => strip(r.lines, width));
  const height = rows.reduce((n, r, i) => n + (r.pictures.length ? Math.max(...r.pictures.map((p) => p.height * r.zoom)) + GAP : 0) + strips[i].height + GAP, GAP);
  const image = { width, height, data: new Uint8Array(width * height * 4) };
  for (let p = 0; p < image.data.length; p += 4) image.data.set(GREY, p);
  let y = GAP;
  rows.forEach((r, i) => {
    if (r.pictures.length) {
      let x = GAP;
      for (const p of r.pictures) {
        blit(image, p, x, y, r.zoom);
        x += p.width * r.zoom + GAP;
      }
      y += Math.max(...r.pictures.map((p) => p.height * r.zoom)) + GAP;
    }
    blit(image, strips[i], 0, y);
    y += strips[i].height + GAP;
  });
  return encodePng(image);
}

function pixelsDiffering(a, b) {
  if (a.width !== b.width || a.height !== b.height) return `${a.width} × ${a.height} against ${b.width} × ${b.height}`;
  let n = 0;
  for (let i = 0; i < a.width * a.height; i++) if ([0, 1, 2, 3].some((c) => a.data[i * 4 + c] !== b.data[i * 4 + c])) n++;
  return n;
}

const wrapped = (text, columns) => text.split('\n').flatMap((line) => line.split(' ').reduce((out, word) => {
  const at = out.length - 1;
  if (out[at] && out[at].length + 1 + word.length > columns) return [...out, word];
  return [...out.slice(0, at), out[at] ? `${out[at]} ${word}` : word];
}, ['']));

async function installRun(folder) {
  const w = await t1922.openWorld();
  const ran = await t1922.install(w, folder);
  const listed = ran.code === 0 ? await t6161.importToolsListed(w) : [];
  return { code: ran.code, said: redacted(t1922.said(ran)).trim(), listed };
}

it("takes #6161's install before and after", async () => {
  const load = loadavg()[0];
  const at = join(HERE, 'install.json');
  const kept = existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) : {};
  const same = kept.main === MAIN && kept.head === HEAD ? kept.runs : {};
  const before = await installRun(mainImport());
  const after = await installRun(IMPORT);
  const runs = { ...same, [process.version]: { zlib: process.versions.zlib, before, after, load_1m: Number(load.toFixed(1)) } };
  const side = (title, run) => [
    { text: title, size: 15 },
    { text: '$ deep install packages/jobs/import', font: 'mono', size: 13 },
    ...wrapped(run.said.split('\n').filter((l) => /^(REFUSED|Installed)/.test(l)).join('\n'), 168).map((text) => ({ text, font: 'mono', size: 12 })),
    { text: `exit ${run.code}`, font: 'mono', size: 13 },
    ...(run.listed.length ? wrapped(`${run.listed.length} import tools listed: ${run.listed.join(', ')}`, 168).map((text) => ({ text, font: 'mono', size: 12 })) : []),
    { text: '' },
  ];
  const rows = Object.entries(runs).sort().map(([node, run]) => ({
    pictures: [], zoom: 1, lines: [
      { text: `Node ${node}, zlib ${run.zlib}: deep install packages/jobs/import in a fresh test hub`, size: 18 },
      ...side(`Before: main ${MAIN}`, run.before),
      ...side(`After: this branch (${HEAD})`, run.after),
    ],
  }));
  writeFileSync(join(HERE, 'install-before-after.png'), sheet(rows));
  writeFileSync(at, `${JSON.stringify({ main: MAIN, head: HEAD, runs }, null, 1)}\n`);
  for (const f of ['install-before-after.png', 'install.json']) console.log(`${f}  ${sha(readFileSync(join(HERE, f)))}`);
}, 900_000);

it("takes #6161's atlases", async () => {
  const load = loadavg()[0];
  const { tools, fixtures } = await registrations();
  const main = mainImport();
  const other = JSON.parse(spawnSync(OTHER_NODE, ['-p', 'JSON.stringify({ node: process.version, zlib: process.versions.zlib })'], { encoding: 'utf8' }).stdout);
  const records = [];
  const rows = ATLAS_SCENES.map((scene) => {
    const tool = tools.find((t) => t.tool.startsWith(`${scene.tool}@`));
    const fixture = fixtures.find((f) => f.name === scene.fixture);
    const mainTool = { ...tool, tool: `${scene.tool} on main` };
    const runs = [written(main, mainTool, fixture, process.execPath), written(main, mainTool, fixture, OTHER_NODE), written(IMPORT, tool, fixture, process.execPath), written(IMPORT, tool, fixture, OTHER_NODE)];
    const differing = runs.slice(1).map((r) => pixelsDiffering(runs[0].picture, r.picture));
    const t = scene.fixture === 'flame.tmx' ? 0.35 : 0;
    const drawnMain = drawn(runs[0].fragment, runs[0].atlas, t);
    const drawnHere = drawn(runs[2].fragment, runs[2].atlas, t);
    const mapDiffering = pixelsDiffering(drawnMain.picture, drawnHere.picture);
    const { width, height } = runs[0].picture;
    const pictures = [...runs.map((r) => r.picture), drawnHere.picture];
    const zoom = Math.max(1, Math.floor(Math.min(1800 / pictures.reduce((n, p) => n + p.width, 0), 240 / Math.max(...pictures.map((p) => p.height)))));
    const mainTag = git(['show', `${MAIN}:packages/jobs/import/index.ts`]).match(new RegExp(`'(${scene.tool}@[0-9.]+)'`))?.[1] ?? `${scene.tool} on main`;
    records.push({
      fixture: scene.fixture, size: [width, height],
      main: { tool: mainTag, this_node: { png: sha(runs[0].atlas), asset: runs[0].asset }, other_node: { png: sha(runs[1].atlas), asset: runs[1].asset } },
      branch: { tool: tool.tool, this_node: { png: sha(runs[2].atlas), asset: runs[2].asset }, other_node: { png: sha(runs[3].atlas), asset: runs[3].asset } },
      pixels_differing_from_main_this_node: differing,
      drawn: { t, main_frame: drawnMain.frame, branch_frame: drawnHere.frame, pixels_differing: mapDiffering, issues: [drawnMain.issues, drawnHere.issues] },
    });
    return {
      pictures, zoom,
      lines: [
        { text: `${scene.fixture}: its atlas, ${width} × ${height} px, four times, then its fragment as deep-show draws it at t ${t} s from this branch's import.`, size: 15 },
        { text: `main's ${mainTag}: ${short(runs[0].asset)} on Node ${process.version} (zlib ${process.versions.zlib}), ${short(runs[1].asset)} on Node ${other.node} (zlib ${other.zlib}) (1st and 2nd).`, size: 14 },
        { text: `this branch's ${tool.tool}: ${short(runs[2].asset)} on Node ${process.version}, ${short(runs[3].asset)} on Node ${other.node} (3rd and 4th).`, size: 14 },
        { text: `Pixels differing from the 1st: ${differing.map((d) => (typeof d === 'number' ? count(d) : d)).join(', ')} of ${count(width * height)}. The fragment drawn from main's atlas and from this branch's: ${typeof mapDiffering === 'number' ? count(mapDiffering) : mapDiffering} pixels differ, frames ${short(drawnMain.frame ?? '')} and ${short(drawnHere.frame ?? '')}`, size: 14 },
      ],
    };
  });
  writeFileSync(join(HERE, 'atlases-compared.png'), sheet(rows));
  writeFileSync(join(HERE, 'atlases.json'), `${JSON.stringify({ node: process.version, zlib: process.versions.zlib, main: MAIN, head: HEAD, atlases: records, load_1m: Number(load.toFixed(1)) }, null, 1)}\n`);
  for (const f of ['atlases-compared.png', 'atlases.json']) console.log(`${f}  ${sha(readFileSync(join(HERE, f)))}`);
}, 900_000);

const APP_SIZE = [1280, 744];

function composed(fragments) {
  const items = {};
  const assets = {};
  let [x, y, row] = [24, 40, 0];
  fragments.forEach(({ name, fragment, only }, k) => {
    const [w, h] = fragment.size;
    if (x + w > 1256) [x, y, row] = [24, y + row + 48, 0];
    for (const [id, { layer, ...item }] of Object.entries(fragment.items)) {
      if (only && id !== only) continue;
      const [px, py] = item.at?.pos ?? [0, 0];
      items[`m${k}-${id}`] = { ...item, id: `m${k}-${id}`, name: `m${k}-${id}`, order: `a${k}`, at: { ...item.at, pos: [px + x, py + y, 0] } };
    }
    items[`t${k}`] = { id: `t${k}`, kind: 'text@1', name: `t${k}`, order: `b${10 + k}`, at: { pos: [x, y - 26, 0] }, params: { font: 'body', paint: { fill: { role: 'ink' } }, text: name, size: 14 } };
    Object.assign(assets, fragment.assets);
    x += Math.max(w, 140) + 32;
    row = Math.max(row, h);
  });
  return { format: 1, profile: 'film', title: 'Tile maps and a sprite sheet imported on this Node', description: 'Each #2388 layout and the #919 sheet, imported by a deep_job run after #6161.', size: APP_SIZE, items, assets };
}

async function appSession() {
  const { tmp, home } = t806.makeHome();
  const world = new t806.World(join(tmp, 'world.json'), { names: { [SESSION]: 'Claude Code: import the tile maps' }, panels: t393.PANELS, docs: { [DOC]: { panel: 'main' } } });
  const hub = await t806.startHub(home, { world: world.path });
  const version = JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')).version;
  writeFileSync(join(t26.rootOf(home), 'setup-finished.json'), JSON.stringify({ version }));
  const work = t26.makeWorktree(join(tmp, 'work'));
  const stand = t806.Stand.start(home, work.path, 'claude-code', SESSION);
  await stand.establish(hub);
  await t26.initialize(stand);
  await t26.callTool(stand, 'deep_claim', t26.claimArgs());
  mkdirSync(join(tmp, 'maps'));
  return { tmp, home, stand };
}

async function appWindow({ tmp, home }) {
  const list = join(tmp, 'windows');
  const swift = spawnSync('swiftc', ['-O', '-module-cache-path', join(tmp, 'swift-cache'), join(REPO, 'docs', 'evidence', '515', 'windows.swift'), '-o', list], { encoding: 'utf8' });
  if (swift.status !== 0) throw Error(`swiftc: ${swift.stderr}`);
  const app = spawn(join(DEBUG, 'deep-app'), [], { cwd: REPO, env: t26.childEnv(home, { DEEP_APP_APPEARANCE: 'light' }), stdio: ['ignore', 'ignore', 'ignore'] });
  t806.own(app.pid);
  await t806.sleep(15_000);
  const opened = await t26.deep(home, ['open', `session/${SESSION}`]);
  if (opened.code !== 0) throw Error(`deep open: ${redacted(opened.stderr)}`);
  for (let k = 0; k < 20; k++) {
    await t806.sleep(2_000);
    const windows = JSON.parse(spawnSync(list, [String(app.pid)], { encoding: 'utf8' }).stdout);
    const main = windows.filter((w) => w.onscreen && w.w * w.h >= 400 * 300).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (main) return { app, id: main.id };
  }
  throw Error('deep-app had no window on screen 55 s after it started');
}

async function windowCamera(session) {
  const { app, id } = await appWindow(session);
  const dir = mkdtempSync(join(session.tmp, 'frames-'));
  const frames = [];
  let going = true;
  let lines = [];
  const loop = (async () => {
    while (going) {
      const file = join(dir, `${frames.length}.png`);
      const frame = { at: Date.now(), lines, file };
      await new Promise((done) => { spawn('/usr/sbin/screencapture', ['-x', '-o', `-l${id}`, file]).on('close', done); });
      frames.push(frame);
      await t806.sleep(100);
    }
  })();
  return {
    say: (next) => { lines = next; },
    drew: () => {},
    stop: async () => { going = false; await loop; app.kill('SIGTERM'); return frames.map((f) => ({ ...f, png: encodePng(covered(readFileSync(f.file))) })); },
  };
}

function canvasStills(home, document, times) {
  const work = mkdtempSync(join(tmpdir(), 'deep-6161-canvas-'));
  try {
    const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3000 }];
    const calls = [
      { call: 'deep show', peer: { pid: 3002, start: 3000 }, doc: DOC, document, include: ['issues'] },
      ...times.map((t, k) => ({ call: 'export', doc: DOC, out: join(work, `still${k}`), video: { codec: 'png_seq' }, size: document.size, frame_rate: [30, 1], track: [], range: { still: { t: `${t}s` } } })),
    ];
    const scenario = { evidence: join(t26.rootOf(home), 'evidence'), sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
    const r = spawnSync(join(DEBUG, 'deep-show'), ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    const replies = JSON.parse(r.stdout.trim().split('\n').at(-1)).replies;
    if (replies.some((x, k) => x.outcome !== (k === 0 ? 'presented' : 'exported'))) throw Error(`canvas stills: ${JSON.stringify(replies).slice(0, 1200)}`);
    return times.map((t, k) => readFileSync(join(work, `still${k}`, readdirSync(join(work, `still${k}`)).find((n) => n.endsWith('.png')))));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const LOOP_TIMES = Array.from({ length: 33 }, (_, k) => Number((k * 0.05).toFixed(2)));

async function canvasCamera(session) {
  const [width, height] = APP_SIZE;
  const frames = [];
  let lines = [];
  let last;
  let png = encodePng({ width, height, data: new Uint8Array(width * height * 4).fill(255) });
  const take = () => frames.push({ at: Date.now(), lines, png });
  return {
    say: (next) => { lines = next; take(); },
    drew: (document) => { last = document; [png] = canvasStills(session.home, document, [0.35]); take(); },
    stop: async () => {
      if (!last) return frames;
      const started = Date.now();
      const moving = canvasStills(session.home, last, LOOP_TIMES);
      return [...frames, ...[0, 1].flatMap((again) => moving.map((still, k) => ({ at: started + (again * moving.length + k) * 50, lines: [...lines, { text: `${last.title}: playing 0 to ${LOOP_TIMES.at(-1)} s, twice`, size: 14 }], png: still })))];
    },
  };
}

async function importOne(session, scene) {
  const files = join(session.tmp, 'maps');
  const put = (from, n) => { writeFileSync(join(files, n), readFileSync(join(from, n))); return join(files, n); };
  const from = scene.sheet ? FIXTURES : join(FIXTURES, '2388');
  const params = scene.sheet ? { from: 'sprites' } : { from: 'tilemap', images: Object.fromEntries(scene.images.map((n) => [n, sha(readFileSync(put(from, n)))])) };
  const inputs = [{ name: 'file', path: put(from, scene.map) }, ...scene.images.map((n) => ({ name: 'image', path: put(from, n) }))];
  const job = await t26.callTool(session.stand, 'deep_job', { op: 'run', kind: 'import', tool: scene.tool, params: JSON.stringify(params), inputs });
  if (job.value?.status !== 'done') return { name: scene.map, answer: redacted(JSON.stringify(job.value ?? job)).slice(0, 600) };
  const at = job.value.outputs.fragment.sha256;
  const fragment = JSON.parse(readFileSync(join(t26.rootOf(session.home), 'evidence', at.slice(0, 2), at.slice(2)), 'utf8'));
  return { name: scene.map, fragment, only: scene.only, receipt: job.value.receipt ?? null, outputs: Object.fromEntries(Object.entries(job.value.outputs).map(([n, o]) => [n, o.sha256])) };
}

async function importRun(title, folder, scenes, cameraOf) {
  const session = await appSession();
  const camera = await cameraOf(session);
  const mono = (text) => ({ text, font: 'mono', size: 14 });
  const head = [{ text: title, size: 18 }, mono('$ deep install packages/jobs/import')];
  camera.say(head);
  await t806.sleep(2_000);
  const ran = await t26.deep(session.home, ['install', folder]);
  const answer = redacted(`${ran.stdout}\n${ran.stderr}`).split('\n').filter((l) => /^(REFUSED|Installed)/.test(l)).join(' ').replace(/"([0-9a-f]{8})[0-9a-f]{56}"/g, '$1…');
  const said = [...head, ...wrapped(answer, 145).map(mono)];
  camera.say(said);
  await t806.sleep(3_000);
  const jobs = [];
  let show;
  for (const scene of scenes) {
    const run = await importOne(session, scene);
    jobs.push(run);
    if (run.answer) {
      camera.say([...said, ...wrapped(`deep_job import ${scene.map}: ${run.answer}`, 145).slice(0, 3).map(mono)]);
      break;
    }
    const document = composed(jobs);
    show = await t806.deepShow(session.stand, { doc: DOC, document, t: '0.35s', size: document.size, include: ['issues', 'pixels'] });
    if (show.reply.outcome !== 'presented') throw Error(`deep_show: ${JSON.stringify(show.reply).slice(0, 1200)}`);
    camera.say([...said, mono(`${jobs.length} of ${scenes.length} imported: ${scene.map}, by ${scene.tool}`)]);
    camera.drew(document);
    await t806.sleep(1_500);
  }
  await t806.sleep(3_000);
  const frames = await camera.stop();
  return { frames, install: { code: ran.code, said: answer }, jobs: jobs.map(({ fragment, only, ...kept }) => kept), show: show ? { outcome: show.reply.outcome, rev: show.reply.rev, issues: show.reply.issues, batches: show.reply.batches } : null };
}

const NOTICE_LINE = [560, 174, 4000, 204];
const CAPTION_HEIGHT = 200;
const LONGEST_STILL = 4_000;

function covered(png) {
  const picture = decodePng(png);
  const [x0, y0, x1, y1] = NOTICE_LINE;
  for (let y = y0; y < Math.min(y1, picture.height); y++) for (let x = x0; x < Math.min(x1, picture.width); x++) picture.data.set(GREY, (y * picture.width + x) * 4);
  return picture;
}

function filmed(name, runs, dir) {
  const parts = [];
  const pictures = new Map();
  for (const frames of runs) frames.forEach((f, k) => {
    const key = `${sha(f.png)} ${JSON.stringify(f.lines)}`;
    if (!pictures.has(key)) {
      const picture = decodePng(f.png);
      const scale = picture.width / APP_SIZE[0];
      const caption = Math.round(CAPTION_HEIGHT * scale);
      const image = { width: picture.width, height: caption + GAP + picture.height, data: new Uint8Array(picture.width * (caption + GAP + picture.height) * 4) };
      for (let p = 0; p < image.data.length; p += 4) image.data.set(p < image.width * caption * 4 ? [255, 255, 255, 255] : GREY, p);
      blit(image, strip(f.lines.map((l) => ({ ...l, size: Math.round(l.size * scale) })), picture.width), 0, 0);
      blit(image, picture, 0, caption + GAP);
      const file = join(dir, `p${pictures.size}.png`);
      writeFileSync(file, encodePng(image));
      pictures.set(key, file);
    }
    parts.push(`file '${pictures.get(key)}'\nduration ${(Math.min((frames[k + 1]?.at ?? Infinity) - f.at, LONGEST_STILL) / 1000).toFixed(3)}`);
  });
  writeFileSync(join(dir, 'list.txt'), `ffconcat version 1.0\n${parts.join('\n')}\n`);
  const made = (extension, args) => {
    const ran = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), ...args, join(HERE, `${name}.${extension}`)], { encoding: 'utf8' });
    if (ran.status !== 0) throw Error(`ffmpeg ${extension}: ${ran.stderr}`);
  };
  made('mp4', ['-vf', 'fps=20,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']);
  made('gif', ['-vf', 'fps=10,scale=1200:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none']);
}

async function beforeAndAfter(name, cameraOf) {
  const load = [loadavg()[0]];
  const { tools } = await registrations();
  const named = (n) => tools.find((t) => t.tool.startsWith(`${n}@`)).tool;
  const scenes = [...APP_MAPS.map((m) => ({ ...m, tool: named('tilemap-import') })), { map: 'sheet.json', images: ['sheet.png'], sheet: true, tool: named('sprites-import') }];
  const on = `Node ${process.version}, zlib ${process.versions.zlib}`;
  const before = await importRun(`Before: main ${MAIN} on ${on}`, mainImport(), scenes.map((s) => ({ ...s, tool: undefined })), cameraOf);
  const after = await importRun(`After: this branch (${HEAD}) on ${on}`, IMPORT, scenes, cameraOf);
  load.push(loadavg()[0]);
  const dir = mkdtempSync(join(tmpdir(), 'deep-6161-film-'));
  try {
    filmed(`${name}-before-after`, [before.frames, after.frames], dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const kept = ({ frames, ...run }) => ({ ...run, frames: frames.length, seconds: Number(((frames.at(-1).at - frames[0].at) / 1000).toFixed(1)) });
  writeFileSync(join(HERE, `${name}.json`), `${JSON.stringify({ node: process.version, zlib: process.versions.zlib, main: MAIN, head: HEAD, before: kept(before), after: kept(after), load_1m: load.map((l) => Number(l.toFixed(1))) }, null, 1)}\n`);
  for (const f of [`${name}-before-after.mp4`, `${name}-before-after.gif`, `${name}.json`]) console.log(`${f}  ${sha(readFileSync(join(HERE, f)))}`);
  return after;
}

it("takes #6161's canvas video", async () => {
  await beforeAndAfter('canvas', canvasCamera);
}, 900_000);

it("takes #6161's app video", async () => {
  const after = await beforeAndAfter('app', windowCamera);
  writeFileSync(join(HERE, 'app-imported-after.png'), after.frames.at(-1).png);
}, 900_000);
