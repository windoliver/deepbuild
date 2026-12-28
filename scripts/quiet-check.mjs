import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { deflateSync, inflateSync } from 'node:zlib';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUSY = join(REPO, 'crates/deep-replica/fixtures/quiet-busy.events.jsonl');
const LOOK = join(REPO, 'crates/deep-canvas-marks/looks/clean.json');
const FLICKS = 705_600_000;
const HUB_DOWN = "The hub isn't answering";
const CALM = 'Nothing needs you';
const ULID = /\b01[0-9A-HJKMNP-TV-Z]{24}\b/;
const SHA256 = /\b[0-9a-fA-F]{64}\b/;
const HANDLE = /\b(?:session|ask|task|claim|verdict|thread|project):[0-9A-Za-z]{6,}/;
const DEBUG = /Io\(|Os \{|Err\(/;
const ZERO = /\b0 (?:asks?|sessions?|rows?|tasks?)\b/;
const TABLE_PAGES = JSON.parse(readFileSync(join(REPO, 'crates/deep-app/pages.json'), 'utf8')).pages.filter((page) => page.address).map((page) => `page/${page.address}`).filter((address) => address !== 'page/welcome');
const CONTROLS = new Set(['button', 'switch', 'checkbox', 'radio_button', 'toggle_button', 'tab', 'link', 'menu_item']);
const CARD_KINDS = [['card-send', /^card-send$/], ['card-option:', /^card-option:/], ['card-step:', /^card-step:/]];
const TARGET_PT = 24;
const LANE_PT = 720;
const LANE_MARGIN_PT = 48;
const WORDS = 5;
const MOVES_ALLOWED = 4;

const FIXTURES = [
  { name: 'empty', launch: { from: 'empty' }, record: null, firstLaunch: true },
  { name: 'busy', launch: { from: 'fixture', fixture: BUSY }, record: BUSY },
  { name: 'hub stopped', launch: { from: 'fixture', fixture: BUSY }, record: BUSY, stop: true, down: true },
  { name: 'source unreadable', launch: { from: 'empty', hub: 'stopped' }, record: null, down: true },
];

const FIX = {
  1: 'keep the window to the list and the page; dock nothing beside them (#1453 rule 1)',
  2: 'a heading, then rows: never a row inside a row (#1453 rule 2)',
  3: 'one line with fixed slots: mark, title, state word and time; no pill, box or label and colon (#1453 rule 3)',
  4: 'use the look\'s title, body or small size (looks/clean.json type) (#1458)',
  5: 'draw it in ink or the one accent; a status color only in a status mark\'s core or a legend (#1453 rule 5)',
  6: 'use a text role that clears 4.5:1 on this fill (#1453 rule 6)',
  7: 'take the line away and let space separate; the list\'s edge is the one line at rest (#1453 rule 7)',
  8: 'change the layout so the page needs no sentence, or add the string to crates/deep-app/safety.json with the issue that requires it (#1453 rule 8)',
  9: 'let a heading carry the word for the rows under it (#1453 rule 9)',
  10: 'keep the whole text in the accessible name of the node that draws it cut (#1453 rule 10)',
  11: `say "${HUB_DOWN}" with since when, never a calm empty or a count of 0, while the hub can't be read (#1453 rule 11)`,
  13: 'draw no shadow or blur at rest in the clean look (#1453 rule 13)',
  15: 'snap the page: only overlays fade, at 120 ms (#1453 rule 15)',
  safety: 'draw the safety row\'s string again where the merge base drew it (crates/deep-app/safety.json)',
  names: 'keep the name in the tree, or record where it went in crates/deep-app/moves.json',
  ids: 'draw the title or a plain word; the ID stays in the node\'s id',
  icons: 'draw the icon at its role\'s size: row or page (looks/clean.json icons) (#1592)',
  figures: 'draw counts and times with tabular figures (tnum) (#1458)',
  controls: 'give the control a fill, a border or a mark at rest that the label beside it lacks',
  targets: `make the control's target at least ${TARGET_PT} pt each way`,
};

const flat = (node, into = [], parents = []) => {
  into.push({ ...node, parents });
  for (const child of node.children ?? []) flat(child, into, [...parents, node]);
  return into;
};
const within = (b, box) => b[0] >= box[0] - 1 && b[1] >= box[1] - 1 && b[0] + b[2] <= box[0] + box[2] + 1 && b[1] + b[3] <= box[1] + box[3] + 1;
const centre = (b) => [b[0] + b[2] / 2, b[1] + b[3] / 2];
const holds = (box, [x, y]) => x >= box[0] && y >= box[1] && x <= box[0] + box[2] && y <= box[1] + box[3];
const quote = (text) => JSON.stringify(String(text).slice(0, 120));
const uncut = (text) => text.replace(/…$/, '');
const letters = (text) => text.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
const rgba = (hex) => [1, 3, 5, 7].map((i) => parseInt(hex.slice(i, i + 2) || 'ff', 16) / 255);
const chroma = (hex) => { const [r, g, b] = rgba(hex); return Math.max(r, g, b) - Math.min(r, g, b); };
const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
const lum = (c) => { const f = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const sameRgb = (a, b) => Boolean(a && b) && a.slice(0, 7).toLowerCase() === b.slice(0, 7).toLowerCase();
const sameColor = (a, b) => Boolean(a && b) && a.padEnd(9, 'f').toLowerCase() === b.padEnd(9, 'f').toLowerCase();
const opaque = (hex) => Boolean(hex) && rgba(hex)[3] > 0;

function lookOf() {
  const look = JSON.parse(readFileSync(LOOK, 'utf8'));
  const resolve = (theme) => {
    const roles = { ...look.roles, ...(look.themes?.[theme]?.roles ?? {}) };
    return Object.fromEntries(Object.entries(roles).map(([role, name]) => [role, String(look.palette[name] ?? name).toLowerCase()]).filter(([, hex]) => /^#[0-9a-f]{6,8}$/.test(hex)));
  };
  return {
    roles: { light: resolve('light'), dark: resolve('dark') },
    status: Object.values(look.status).map((hex) => hex.toLowerCase()),
    sizes: new Set(Object.values(look.type).map((t) => t.size)),
    icons: new Set(Object.values(look.icons)),
    code: look.chrome_fonts.code,
  };
}

function recordOf(path) {
  const strings = new Set();
  const ids = new Set();
  if (!path) return { strings: [], ids: [] };
  const walk = (value, key) => {
    if (typeof value === 'string') {
      if (value.trim().length >= 3) strings.add(value.trim());
      if (/^[0-9a-f]{40,64}$/i.test(value) || ULID.test(value) || ['id', 'session_id', 'session', 'thread', 'ask', 'key', 'ref', 'hash', 'diff', 'commit'].includes(key)) ids.add(value.replace(/^[a-z_]+[:/]/, ''));
    } else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, k);
  };
  for (const line of readFileSync(path, 'utf8').split('\n').filter(Boolean)) walk(JSON.parse(line));
  return { strings: [...strings].sort((a, b) => b.length - a.length), ids: [...ids].filter((id) => id.length >= 16) };
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type, 'latin1'), data]); return Buffer.concat([u32(data.length), body, u32(crc32(body))]); };
const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function storedZlib(raw) {
  const parts = [Buffer.from([0x78, 0x01])];
  for (let at = 0; ; at += 65535) {
    const piece = raw.subarray(at, at + 65535);
    const last = at + 65535 >= raw.length;
    const head = Buffer.alloc(5);
    head[0] = last ? 1 : 0;
    head.writeUInt16LE(piece.length, 1);
    head.writeUInt16LE(piece.length ^ 0xffff, 3);
    parts.push(head, piece);
    if (last) break;
  }
  let a = 1;
  let b = 0;
  for (const x of raw) { a = (a + x) % 65521; b = (b + a) % 65521; }
  parts.push(u32(((b << 16) | a) >>> 0));
  return Buffer.concat(parts);
}

function encodePng({ width, height, pixels }, zlib) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const ihdr = Buffer.concat([u32(width), u32(height), Buffer.from([8, 6, 0, 0, 0])]);
  return Buffer.concat([PNG_HEAD, chunk('IHDR', ihdr), chunk('IDAT', zlib(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function decodePng(path) {
  const file = readFileSync(path);
  let at = 8;
  let width = 0;
  let height = 0;
  let channels = 4;
  const data = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); channels = body[9] === 2 ? 3 : 4; }
    if (type === 'IDAT') data.push(body);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const line = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[y * stride + x - channels] : 0;
      const b = y > 0 ? line[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? line[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const predicted = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      line[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + predicted) & 0xff;
    }
  }
  if (channels === 4) return { width, height, pixels: line };
  const pixels = Buffer.alloc(width * height * 4, 0xff);
  for (let i = 0; i < width * height; i++) line.copy(pixels, i * 4, i * 3, i * 3 + 3);
  return { width, height, pixels };
}

function contactSheet(paths, out) {
  const shrink = 6;
  const gap = 8;
  const columns = 4;
  const pictures = paths.map(decodePng);
  const cell = [Math.max(...pictures.map((p) => Math.ceil(p.width / shrink))), Math.max(...pictures.map((p) => Math.ceil(p.height / shrink)))];
  const rows = Math.ceil(pictures.length / columns);
  const width = columns * cell[0] + (columns + 1) * gap;
  const height = rows * cell[1] + (rows + 1) * gap;
  const pixels = Buffer.alloc(width * height * 4, 0x80);
  pictures.forEach((picture, i) => {
    const ox = gap + (i % columns) * (cell[0] + gap);
    const oy = gap + Math.floor(i / columns) * (cell[1] + gap);
    for (let y = 0; y < Math.ceil(picture.height / shrink); y++) {
      for (let x = 0; x < Math.ceil(picture.width / shrink); x++) {
        const from = (y * shrink * picture.width + x * shrink) * 4;
        picture.pixels.copy(pixels, ((oy + y) * width + ox + x) * 4, from, from + 4);
      }
    }
  });
  writeFileSync(out, encodePng({ width, height, pixels }, (raw) => deflateSync(raw, { level: 9 })));
}

const EVIDENCE = (() => {
  const width = 320;
  const height = 200;
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels.set(y < 40 ? [26, 163, 200, 255] : x < 80 ? [245, 245, 246, 255] : [255, 255, 255, 255], (y * width + x) * 4);
  const picture = encodePng({ width, height, pixels }, storedZlib);
  const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const manifest = Buffer.from(JSON.stringify({ pictures: [{ sha256: sha(picture), size: [width, height] }] }));
  return [picture, manifest].map((bytes) => ({ sha: sha(bytes), bytes }));
})();

class Drive {
  constructor(bin, env) {
    this.child = spawn(bin, ['--out', env.out], { cwd: REPO, env: env.vars, stdio: ['pipe', 'pipe', 'pipe'] });
    this.buffer = '';
    this.waiting = [];
    this.err = '';
    this.t = 0;
    this.child.stdout.setEncoding('utf8').on('data', (d) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed;
        try { parsed = JSON.parse(line); } catch { parsed = { unparsed: line }; }
        this.waiting.shift()?.(parsed);
      }
    });
    this.child.stderr.setEncoding('utf8').on('data', (d) => { this.err = (this.err + d).slice(-2000); });
    this.child.on('exit', () => { for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
    this.child.on('error', (error) => { for (const wake of this.waiting.splice(0)) wake({ exited: true, error: error.message }); });
  }

  next(ms) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  }

  async call(args) {
    const reply = this.next(300_000);
    this.child.stdin.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.ok !== true) throw Error(`deep-drive's ${args.call} answered ${JSON.stringify(got).slice(0, 400)} ${this.err.slice(-600)}`);
    if (typeof got.t === 'number') this.t = got.t;
    return got;
  }

  wait(ms) {
    return this.call({ call: 'wait_for', wait_for: { t: this.t + Math.round((ms * FLICKS) / 1000) }, timeout: ms + 1000 });
  }

  async stop() {
    try { this.child.stdin.end(); } catch {}
    if (this.child.exitCode !== null || this.child.signalCode !== null || this.child.pid === undefined) return;
    const exited = new Promise((resolve) => this.child.once('exit', resolve));
    const timer = setTimeout(() => { try { process.kill(this.child.pid, 'SIGKILL'); } catch {} }, 5000);
    await exited;
    clearTimeout(timer);
  }
}

function envFor(dir) {
  const home = join(dir, 'h');
  const out = join(dir, 'out');
  mkdirSync(out, { recursive: true });
  for (const { sha, bytes } of EVIDENCE) {
    const folder = join(home, '.deepbuild', 'evidence', sha.slice(0, 2));
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, sha.slice(2)), bytes);
  }
  const confirm = join(dir, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const vars = {};
  for (const [key, value] of Object.entries(process.env)) {
    if ((key.startsWith('DEEP_') && key !== 'DEEP_HUB_PLANT') || key.startsWith('XDG_')) continue;
    vars[key] = value;
  }
  Object.assign(vars, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C', TZ: 'UTC', DEEP_APP_TEST_CONFIRM: confirm });
  return { out, vars };
}

const rowAddress = (id) => (typeof id === 'string' ? /^(session|ask|project):([^:]+)$/.exec(id) : null);
const fileName = (fixture, address, window, theme) => `${`${fixture}-${address}-${window}-${theme}`.replace(/[^0-9A-Za-z.-]+/g, '_')}.png`;

async function read({ bin, fixture, size, window, theme, out, motion }) {
  const dir = mkdtempSync(join(tmpdir(), 'quiet-check-'));
  const drive = new Drive(bin, envFor(dir));
  try {
    const ready = await drive.next(300_000);
    if (ready.ready !== true) throw Error(`deep-drive didn't start: ${JSON.stringify(ready).slice(0, 300)} ${drive.err.slice(-600)}`);
    const launched = await drive.call({ call: 'launch', launch: { ...fixture.launch, size, theme } });
    await drive.wait(1000);
    if (fixture.stop) await drive.call({ call: 'hub', hub: { state: 'stopped' } });
    if (fixture.down) await drive.wait(3000);
    const first = await drive.call({ call: 'see' });
    const listed = flat(first.snapshot.tree).map((n) => rowAddress(n.id)).filter(Boolean).map((m) => `${m[1]}/${m[2]}`);
    const sessions = fixture.record ? readFileSync(fixture.record, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).session_id).filter((id) => typeof id === 'string').map((id) => `session/${id}`) : [];
    const addresses = [...new Set([first.address, ...listed, ...sessions, ...TABLE_PAGES].filter(Boolean))];
    const pages = [];
    const keep = async (address, seen, early) => {
      let picture = null;
      if (out) {
        picture = fileName(fixture.name, address, window, theme);
        copyFileSync((await drive.call({ call: 'screenshot', screenshot: {} })).path, join(out, picture));
      }
      pages.push({ address, snapshot: seen.snapshot, early, picture });
    };
    let moved = null;
    let last = first.snapshot;
    for (const address of addresses) {
      const isFirst = address === first.address && !pages.length;
      const row = flat(last.tree).find((n) => n.id === address.replace('/', ':') && CONTROLS.has(n.role));
      const watch = motion && !moved && !isFirst && Boolean(row) && address.startsWith('session/');
      if (watch) await drive.call({ call: 'motion', motion: { action: 'start' } });
      if (!isFirst) {
        if (watch) await drive.call({ call: 'act', locator: { id: row.id }, act: { kind: 'click' } });
        else await drive.call({ call: 'open', open: { address } });
      }
      let early = null;
      if (address.startsWith('ask/')) {
        if (isFirst) {
          await drive.call({ call: 'open', open: { address: 'page/agents' } });
          await drive.call({ call: 'open', open: { address } });
        }
        const option = flat((await drive.call({ call: 'see' })).snapshot.tree).find((n) => typeof n.id === 'string' && n.id.startsWith('card-option:'));
        if (option) {
          await drive.call({ call: 'act', locator: { id: option.id }, act: { kind: 'click' } });
          await drive.wait(100);
          early = (await drive.call({ call: 'see' })).snapshot;
        }
      }
      const settle = !isFirst || Boolean(early);
      if (settle) await drive.wait(watch ? 1000 : 600);
      if (watch) moved = { address, recording: (await drive.call({ call: 'motion', motion: { action: 'stop' } })).recording };
      const seen = settle ? await drive.call({ call: 'see' }) : first;
      last = seen.snapshot;
      if (seen.address === address) await keep(address, seen, early);
    }
    if (fixture.firstLaunch) {
      await drive.call({ call: 'close', replica: launched.replica });
      await drive.call({ call: 'launch', launch: { ...fixture.launch, setup: 'unfinished', size, theme } });
      await drive.wait(1000);
      const seen = await drive.call({ call: 'see' });
      if (seen.address === 'page/welcome') await keep(seen.address, seen, null);
    }
    return { pages, moved };
  } finally {
    await drive.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}

function units(snapshot, runs) {
  const nodes = flat(snapshot.tree).filter((n) => n.name && n.role !== 'text_run');
  return runs.map((run) => {
    const text = uncut(run.text);
    const holder = nodes.filter((n) => within(run.bounds, n.bounds) && n.name.includes(text)).sort((a, b) => a.bounds[2] * a.bounds[3] - b.bounds[2] * b.bounds[3])[0];
    const whole = holder && holder.name.replace(/\s+/g, '').length > run.text.replace(/\s+/g, '').length + 2 && !run.text.endsWith('…');
    return { run, text: whole ? holder.name : run.text, holder };
  });
}

function chromeWords(text, record) {
  if (record.strings.some((s) => s.includes(uncut(text).trim()))) return 0;
  let rest = text;
  for (const s of record.strings) if (rest.includes(s)) rest = rest.split(s).join(' ');
  return letters(rest);
}

const safetyMatch = (row, text) => {
  if (!/\{\d+\}/.test(row.string)) return text.includes(row.string);
  const parts = row.string.split(/\{\d+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(parts.join('.+?'), 's').test(text);
};

const shownStrings = (snapshot) => (snapshot ? [...flat(snapshot.tree).map((n) => n.name ?? ''), ...(snapshot.runs ?? []).map((r) => r.text)].filter(Boolean) : []);
const inPicture = (snapshot, bounds) => (snapshot.views ?? []).some((v) => /canvas|terminal|evidence|picture/.test(v.name) && within(bounds, v.bounds));

function judge(page, ctx) {
  const { snapshot } = page;
  const { fixture, theme, look, record, safety } = ctx;
  const found = [];
  const add = (rule, what) => found.push([String(rule), what]);
  const nodes = flat(snapshot.tree);
  const root = snapshot.tree;
  const scale = root.bounds[2] / ctx.size[0];
  const roles = look.roles[theme];
  const runs = (snapshot.runs ?? []).filter((r) => !inPicture(snapshot, r.bounds));
  const painted = (snapshot.painted ?? []).filter((p) => !inPicture(snapshot, p.bounds));
  const drawn = units(snapshot, runs);
  const marks = nodes.filter((n) => typeof n.id === 'string' && (/:mark$/.test(n.id) || /legend/.test(n.id)));
  const accents = [roles.accent, roles.focus].filter(Boolean);
  const background = painted[0]?.fill;

  for (const child of root.children ?? []) {
    if (child.id === 'list' || child.id === page.address || !child.bounds[2] || !child.bounds[3]) continue;
    add(1, `${child.role} ${quote(child.id ?? child.name ?? '')} is a region of its own beside the list and the page`);
  }
  const own = nodes.find((n) => n.id === page.address);
  const lane = own ? Math.min(LANE_PT, own.bounds[2] / scale - LANE_MARGIN_PT) * scale : 0;
  for (const n of own?.children ?? []) {
    if (n.id === 'lane' || n.id === 'box') continue;
    if (n.bounds[2] > lane + scale && n.bounds[3] < 0.25 * own.bounds[3]) add(1, `${n.role} ${quote(n.id ?? n.name ?? '')} is a strip docked across the page, a surface outside the list and the page's lane`);
  }

  for (const n of nodes) if (n.role === 'row' && n.parents.some((p) => p.role === 'row')) add(2, `row ${quote(n.id)} sits inside another row`);

  for (const n of nodes.filter((x) => x.role === 'row')) {
    for (const p of painted) {
      if (opaque(p.fill) && within(p.bounds, n.bounds) && (p.bounds[2] < n.bounds[2] - 2 || p.bounds[3] < n.bounds[3] - 2) && !sameRgb(p.fill, roles.selected)) add(3, `row ${quote(n.id)} draws a filled box at ${JSON.stringify(p.bounds)}`);
    }
    for (const u of drawn) if (within(u.run.bounds, n.bounds) && /:$/.test(u.run.text.trim())) add(3, `row ${quote(n.id)} draws a label and colon ${quote(u.run.text)}`);
  }

  for (const r of runs) if (r.face !== look.code && !look.sizes.has(Math.round(r.size))) add(4, `${quote(r.text)} is drawn at ${r.size} pt`);

  for (const r of runs) {
    if (!r.color || chroma(r.color) < 0.12 || marks.some((m) => within(r.bounds, m.bounds))) continue;
    if (look.status.some((s) => sameRgb(s, r.color))) add(5, `${quote(r.text)} is drawn in the status color ${r.color.slice(0, 7)} outside a status mark`);
    else if (!accents.some((a) => sameRgb(a, r.color))) add(5, `${quote(r.text)} is drawn in ${r.color.slice(0, 7)}, a second accent`);
  }
  for (const p of painted) {
    for (const color of [p.fill, p.border]) {
      if (!opaque(color) || chroma(color) < 0.12 || marks.some((m) => within(p.bounds, m.bounds))) continue;
      if (look.status.some((s) => sameRgb(s, color))) add(5, `a box at ${JSON.stringify(p.bounds)} is drawn in the status color ${color.slice(0, 7)} outside a status mark`);
      else if (!accents.some((a) => sameRgb(a, color))) add(5, `a box at ${JSON.stringify(p.bounds)} is drawn in ${color.slice(0, 7)}, a second accent`);
    }
  }

  for (const r of runs) {
    if (!r.color) continue;
    let under = [1, 1, 1, 1];
    for (const p of painted) if (opaque(p.fill) && holds(p.bounds, centre(r.bounds))) under = over(rgba(p.fill), under);
    const ratio = contrast(over(rgba(r.color), under), under);
    if (ratio < 4.5) add(6, `${quote(r.text)} reads ${ratio.toFixed(2)}:1 on its fill`);
  }

  const list = nodes.find((n) => n.id === 'list');
  for (const p of painted) {
    if (!opaque(p.border) || !p.widths.some((w) => w > 0) || sameRgb(p.border, roles.focus)) continue;
    if (Math.max(p.bounds[2], p.bounds[3]) <= TARGET_PT * scale) continue;
    const sides = p.widths.filter((w) => w > 0).length;
    if (list && sides === 1 && p.widths[1] > 0 && Math.abs(p.bounds[0] + p.bounds[2] - (list.bounds[0] + list.bounds[2])) <= 4 * scale) continue;
    const row = nodes.find((n) => n.role === 'row' && within(n.bounds, p.bounds) && within(p.bounds, [n.bounds[0] - 4 * scale, n.bounds[1] - 4 * scale, n.bounds[2] + 8 * scale, n.bounds[3] + 8 * scale]));
    add(7, row ? `row ${quote(row.id)} is drawn in a ${Math.max(...p.widths)} pt border` : `a ${Math.max(...p.widths)} pt line at ${JSON.stringify(p.bounds)} is drawn at rest`);
  }
  for (const p of painted) if (p.blur !== null && p.blur !== undefined && opaque(p.fill)) add(13, `a shadow at ${JSON.stringify(p.bounds)} is drawn at rest`);

  const said = new Set();
  for (const u of drawn) {
    if (said.has(u.text)) continue;
    said.add(u.text);
    if (chromeWords(u.text, record) < WORDS || safety.some((row) => safetyMatch(row, u.text))) continue;
    add(8, `the chrome string ${quote(u.text)} has ${letters(u.text)} words`);
  }

  const counts = new Map();
  for (const u of drawn) {
    const phrase = u.run.text.trim().toLowerCase();
    if (!/\p{L}{2,}/u.test(phrase) || /\d/.test(phrase) || record.strings.some((s) => s.toLowerCase() === uncut(phrase))) continue;
    counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
  }
  for (const [phrase, n] of counts) if (n > 2) add(9, `${quote(phrase)} shows ${n} times`);

  for (const r of runs) {
    if (!(r.cut || r.text.endsWith('…'))) continue;
    const text = uncut(r.text).trim();
    if (!nodes.some((n) => n.name && within(r.bounds, n.bounds) && n.name.startsWith(text) && n.name.length > text.length)) add(10, `${quote(r.text)} is cut and no node around it names the whole text`);
  }

  if (fixture.down) {
    for (const u of drawn) if (u.text.includes(CALM)) add(11, `${quote(u.text)} reads calm with the hub down`);
    for (const n of nodes) {
      if ((n.id === 'empty' || n.id === 'list-empty') && String(n.value ?? '') === 'idle') add(11, `the empty line ${n.id} reads calm (value idle) with the hub down`);
      if (n.name && ZERO.test(n.name)) add(11, `${n.role} ${quote(n.id)} counts ${quote(n.name)} with the hub down`);
      else if (typeof n.value === 'string' && n.value.trim() === '0') add(11, `${n.role} ${quote(n.id)} counts 0 with the hub down`);
    }
    for (const r of runs) if (r.text.trim() === '0' || ZERO.test(r.text)) add(11, `${quote(r.text)} counts 0 with the hub down`);
    const own = nodes.find((n) => n.id === page.address);
    if (own && !shownStrings({ tree: own, runs: runs.filter((r) => within(r.bounds, own.bounds)) }).some((t) => t.includes(HUB_DOWN))) add(11, `the page doesn't say "${HUB_DOWN}"`);
  }

  for (const u of drawn) {
    const holder = u.holder?.id ?? u.holder?.name ?? 'a run';
    const text = (u.run.cut || u.run.text.endsWith('…')) && u.holder ? u.holder.name : u.run.text;
    const prefix = text.split(/[^0-9A-Za-z]+/).find((t) => t.length >= 6 && /\d/.test(t) && record.ids.some((id) => id.toLowerCase().startsWith(t.toLowerCase())));
    if (prefix || ULID.test(text) || SHA256.test(text) || HANDLE.test(text)) add('ids', `${quote(holder)} draws ${quote(text)}`);
    if (DEBUG.test(text)) add('ids', `${quote(holder)} draws an error's debug form ${quote(text)}`);
  }

  for (const icon of snapshot.icons ?? []) if (!look.icons.has(icon.size)) add('icons', `the ${icon.icon} icon at ${JSON.stringify(icon.bounds)} is ${icon.size} pt`);

  for (const r of runs) if (/\d/.test(r.text) && r.face !== look.code && r.tabular === false) add('figures', `${quote(r.text)} draws proportional figures`);

  const controls = nodes.filter((n) => CONTROLS.has(n.role) && n.bounds[2] > 0 && n.bounds[3] > 0 && !inPicture(snapshot, n.bounds));
  const cue = (c) => {
    const own = runs.filter((r) => within(r.bounds, c.bounds));
    const boxes = painted.filter((p) => within(p.bounds, c.bounds) && ((opaque(p.fill) && !sameColor(p.fill, background)) || (opaque(p.border) && p.widths.some((w) => w > 0) && !sameRgb(p.border, roles.focus))));
    const mark = (snapshot.icons ?? []).some((i) => within(i.bounds, c.bounds)) || nodes.some((m) => m.parents.some((p) => p.id === c.id && p.bounds === c.bounds) && typeof m.id === 'string' && /:mark$/.test(m.id));
    return { own, style: own[0] ? `${own[0].size}/${own[0].weight}/${own[0].color}` : '', box: boxes.map((p) => `${p.fill}|${p.border}`).sort().join(','), mark };
  };
  const labels = runs.filter((r) => !controls.some((c) => within(r.bounds, c.bounds)));
  const region = (b) => (root.children ?? []).find((child) => within(b, child.bounds))?.id;
  const distance = (a, b) => Math.hypot(centre(a)[0] - centre(b)[0], centre(a)[1] - centre(b)[1]);
  for (const c of controls) {
    const k = cue(c);
    if (!k.own.length || k.box || k.mark) continue;
    const near = labels.filter((r) => region(r.bounds) === region(c.bounds) && r.bounds[1] + r.bounds[3] >= c.bounds[1] - 48 * scale && r.bounds[1] <= c.bounds[1] + c.bounds[3] + 48 * scale).sort((a, b) => distance(a.bounds, c.bounds) - distance(b.bounds, c.bounds))[0];
    if (near && `${near.size}/${near.weight}/${near.color}` === k.style) add('controls', `${c.role} ${quote(c.id ?? c.name)} draws as the label ${quote(near.text)} beside it, with no fill, border or mark at rest`);
  }
  const bySign = new Map();
  for (const c of controls.filter((x) => CARD_KINDS.some(([, re]) => re.test(x.id ?? '')))) {
    const k = cue(c);
    const sign = `${k.style}#${k.box}#${k.mark}`;
    bySign.set(sign, [...(bySign.get(sign) ?? []), c.id]);
  }
  for (const ids of bySign.values()) {
    const kinds = CARD_KINDS.filter(([, re]) => ids.some((id) => re.test(id))).map(([kind]) => kind);
    if (kinds.length >= 2) add('controls', `the card draws ${ids.map(quote).join(', ')} alike, with nothing at rest to tell ${kinds.join(', ')} apart`);
  }
  for (const c of controls) {
    const [w, h] = [c.bounds[2] / scale, c.bounds[3] / scale];
    if (w < TARGET_PT - 0.5 || h < TARGET_PT - 0.5) add('targets', `${c.role} ${quote(c.id ?? c.name)} is a ${+w.toFixed(1)}×${+h.toFixed(1)} pt target`);
  }
  return found;
}

function compare(page, base, ctx) {
  if (!base) return [];
  const found = [];
  const mine = shownStrings(page.snapshot).concat(shownStrings(page.early));
  const theirs = shownStrings(base.snapshot).concat(shownStrings(base.early));
  for (const row of ctx.safety) {
    if (theirs.some((t) => safetyMatch(row, t)) && !mine.some((t) => safetyMatch(row, t))) found.push(['safety', `the page no longer shows the safety row ${quote(row.string)} (${row.issue}) that the merge base showed`]);
  }
  const named = (snapshot) => flat(snapshot.tree).filter((n) => n.role !== 'text_run').map((n) => n.name).filter(Boolean);
  const names = new Set(named(page.snapshot));
  for (const name of new Set(named(base.snapshot))) {
    if (names.has(name)) continue;
    const moves = ctx.moves.filter((m) => m.from === name);
    if (!moves.length) found.push(['names', `the accessible name ${quote(name)} left the tree, and no move in moves.json says where it went`]);
    else if (!moves.some((m) => names.has(m.to))) found.push(['names', `the accessible name ${quote(name)} moved to ${moves.map((m) => `${quote(m.to)} (${m.by})`).join(' or ')}, which the tree doesn't hold`]);
  }
  return found;
}

function stillness(moved) {
  const inputs = moved.recording?.inputs ?? [];
  const frames = moved.recording?.frames ?? [];
  const from = inputs[0]?.t ?? frames[0]?.t ?? 0;
  const seq = new Map();
  frames.filter((f) => f.t >= from).forEach((f, i) => {
    for (const e of f.elements) {
      const list = seq.get(e.id) ?? Array(i).fill('absent');
      list.push(JSON.stringify([e.bounds, e.opacity]));
      seq.set(e.id, list);
    }
    for (const list of seq.values()) if (list.length === i) list.push('absent');
  });
  const found = [];
  for (const [id, list] of seq) {
    const changes = list.filter((v, i) => i > 0 && v !== list[i - 1]).length;
    if (changes > MOVES_ALLOWED) found.push(['15', `${quote(id)} changes its bounds or opacity on ${changes} steps after the page change, instead of snapping`]);
  }
  return found;
}

const BUILD = ['cargo', 'build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'deep-app/test-confirm'];

function lease(cwd, vars = {}) {
  execFileSync(join(REPO, 'scripts/lease'), BUILD, { cwd, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...vars }, stdio: ['ignore', 'inherit', 'inherit'] });
}

function builtDrive() {
  lease(REPO);
  return join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive');
}

function mergeBaseDrive(drive) {
  const git = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();
  const main = ['origin/main', 'main'].find((ref) => { try { git('rev-parse', '--verify', '-q', ref); return true; } catch { return false; } });
  if (!main) return drive;
  const base = git('merge-base', 'HEAD', main);
  if (base === git('rev-parse', 'HEAD') && !git('status', '--porcelain', '--', 'crates', 'Cargo.toml', 'Cargo.lock')) return drive;
  const home = join(REPO, 'target', 'quiet-base');
  const bin = join(home, `${base}.deep-drive`);
  if (existsSync(bin)) return bin;
  const source = join(home, 'src');
  rmSync(source, { recursive: true, force: true });
  mkdirSync(source, { recursive: true });
  execFileSync('sh', ['-c', `git archive "${base}" | tar -x -C "${source}"`], { cwd: REPO, stdio: ['ignore', 'inherit', 'inherit'] });
  lease(source, { CARGO_TARGET_DIR: join(home, 'target') });
  copyFileSync(join(home, 'target', 'debug', 'deep-drive'), bin);
  return bin;
}

async function pool(jobs, width) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(width, jobs.length) }, async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await jobs[i]();
    }
  }));
  return results;
}

async function main() {
  const { values } = parseArgs({ options: { drive: { type: 'string' }, base: { type: 'string' }, theme: { type: 'string' }, window: { type: 'string' }, safety: { type: 'string' }, moves: { type: 'string' }, out: { type: 'string' } } });
  const themes = values.theme ? [values.theme] : ['light', 'dark'];
  const windows = values.window ? [values.window] : ['960x640', '1512x982'];
  if (themes.some((t) => !['light', 'dark'].includes(t)) || windows.some((w) => !/^\d+x\d+$/.test(w))) {
    console.error('usage: node scripts/quiet-check.mjs [--drive <deep-drive>] [--base <deep-drive>] [--theme light|dark] [--window <WxH>] [--safety <file>] [--moves <file>] [--out <dir>]');
    return 2;
  }
  let drive;
  let base;
  try {
    drive = values.drive ?? builtDrive();
    base = values.base ?? mergeBaseDrive(drive);
  } catch (error) {
    console.error(`BLOCKED quiet check: deep-drive couldn't be built: ${error.message}`);
    return 2;
  }
  const look = lookOf();
  const safety = JSON.parse(readFileSync(values.safety ?? join(REPO, 'crates/deep-app/safety.json'), 'utf8'));
  const moves = JSON.parse(readFileSync(values.moves ?? join(REPO, 'crates/deep-app/moves.json'), 'utf8'));
  if (values.out) mkdirSync(values.out, { recursive: true });
  const plan = FIXTURES.flatMap((fixture) => themes.flatMap((theme) => windows.map((window) => ({ fixture, theme, window, size: window.split('x').map(Number) }))));
  const jobs = [
    ...plan.map((p) => () => read({ ...p, bin: drive, out: values.out, motion: true })),
    ...(base === drive ? [] : plan.map((p) => () => read({ ...p, bin: base, out: null, motion: false }))),
  ];
  let results;
  try {
    results = await pool(jobs, Math.max(2, Math.min(8, Math.floor(cpus().length / 2))));
  } catch (error) {
    console.error(`BLOCKED quiet check: ${error.message}`);
    return 2;
  }
  const records = new Map(FIXTURES.map((f) => [f.name, recordOf(f.record)]));
  const findings = [];
  const pages = [];
  plan.forEach((p, i) => {
    const mine = results[i];
    const theirs = base === drive ? null : results[plan.length + i];
    const ctx = { ...p, look, safety, moves, record: records.get(p.fixture.name) };
    for (const page of mine.pages) {
      const found = [...judge(page, ctx), ...compare(page, theirs?.pages.find((b) => b.address === page.address), ctx), ...(mine.moved?.address === page.address ? stillness(mine.moved) : [])];
      for (const [rule, what] of found) findings.push(`${p.fixture.name} · page ${page.address} · window ${p.window} · ${p.theme} · rule ${rule}: ${what}. Fix: ${FIX[rule]}`);
      pages.push({ fixture: p.fixture.name, page: page.address, window: p.window, theme: p.theme, picture: page.picture });
    }
    for (const gone of theirs?.pages.filter((b) => !mine.pages.some((m) => m.address === b.address)) ?? []) {
      findings.push(`${p.fixture.name} · page ${gone.address} · window ${p.window} · ${p.theme} · rule names: the page the merge base opened at ${quote(gone.address)} no longer opens. Fix: ${FIX.names}`);
    }
  });
  const unique = [...new Set(findings)];
  if (values.out) {
    writeFileSync(join(values.out, 'report.json'), `${JSON.stringify({ pages, findings: unique }, null, 2)}\n`);
    contactSheet(pages.map((p) => join(values.out, p.picture)), join(values.out, 'contact-sheet.png'));
  }
  for (const line of unique) console.log(line);
  console.log(`quiet check: ${unique.length} finding${unique.length === 1 ? '' : 's'} on ${pages.length} pages, ${FIXTURES.length} fixtures at ${windows.join(' and ')} in ${themes.join(' and ')}${base === drive ? ', with no merge-base tree to compare' : ''}`);
  return unique.length ? 1 : 0;
}

process.exitCode = await main();
