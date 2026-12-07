import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUSY = join(REPO, 'crates/deep-replica/fixtures/plain-words.events.jsonl');
const FLICKS = 705_600_000;
const HUB_DOWN = "The hub isn't answering";
const CALM = 'Nothing needs you';
const ULID = /01[0-9A-HJKMNP-TV-Z]{24}/;
const SHA256 = /\b[0-9a-fA-F]{64}\b/;
const DEBUG = /Io\(|Os \{|Err\(/;
const ZERO = /\b0 (?:asks?|sessions?|rows?|tasks?)\b/;

const FIXTURES = [
  { name: 'empty', launch: { from: 'empty' }, down: false },
  { name: 'busy', launch: { from: 'fixture', fixture: BUSY }, down: false },
  { name: 'hub stopped', launch: { from: 'fixture', fixture: BUSY }, stop: true, down: true },
  { name: 'source unreadable', launch: { from: 'empty', hub: 'stopped' }, down: true },
];

const FIX = {
  'raw id': 'draw the title or a plain word; the ID stays in the node\'s id, and a session\'s page keeps the real names',
  'debug form': 'say what happened and what happens next through hub::why; the error\'s debug form never shows',
  'calm while down': `draw the hub-not-answering empty (empties::Empty::Unreachable), never "${CALM}" or an idle empty line`,
  'count of 0': 'say the hub isn\'t answering in place of the count; never a 0 that can\'t be read',
  'outage unsaid': `say "${HUB_DOWN}" on the page while the hub is down (rows::hub_down_line)`,
};

const flat = (node, into = []) => {
  into.push(node);
  for (const child of node.children ?? []) flat(child, into);
  return into;
};

const drawn = (snapshot) => [
  ...flat(snapshot.tree).flatMap((n) => [
    { where: `${n.role} ${JSON.stringify(n.id ?? null)}`, text: n.name ?? '' },
    { where: `${n.role} ${JSON.stringify(n.id ?? null)} value`, text: typeof n.value === 'string' ? n.value : '' },
  ]),
  ...(snapshot.runs ?? []).map((r) => ({ where: `a run at ${JSON.stringify(r.bounds)}`, text: r.text })),
].filter((x) => x.text);

const recordIds = (fixture) => {
  if (!fixture) return [];
  const ids = new Set();
  for (const line of readFileSync(fixture, 'utf8').split('\n').filter(Boolean)) {
    const row = JSON.parse(line);
    for (const id of [row.session_id, row.event?.id, row.event?.subject]) if (typeof id === 'string' && id.length >= 16) ids.add(id);
  }
  return [...ids];
};

const inside = (b, box) => b[0] >= box[0] - 1 && b[1] >= box[1] - 1 && b[0] + b[2] <= box[0] + box[2] + 1 && b[1] + b[3] <= box[1] + box[3] + 1;

const detail = (snapshot, page) => {
  const node = page.startsWith('session/') ? flat(snapshot.tree).find((n) => n.id === page) : undefined;
  if (!node) return new Set();
  return new Set(drawn({ tree: node, runs: (snapshot.runs ?? []).filter((r) => inside(r.bounds, node.bounds)) }).map((x) => x.text));
};

const sessionsOf = (fixture) => (fixture ? [...new Set(readFileSync(fixture, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line).session_id).filter((id) => typeof id === 'string').map((id) => `session/${id}`))] : []);

function judge(snapshot, page, fixture, ids) {
  const found = [];
  const real = detail(snapshot, page);
  for (const { where, text } of drawn(snapshot)) {
    const id = ids.find((x) => text.includes(x));
    if (!real.has(text) && (ULID.test(text) || SHA256.test(text) || id)) found.push(['raw id', `${where} draws ${JSON.stringify(text.slice(0, 120))}`]);
    if (DEBUG.test(text)) found.push(['debug form', `${where} draws ${JSON.stringify(text.slice(0, 120))}`]);
    if (fixture.down && text.includes(CALM)) found.push(['calm while down', `${where} draws ${JSON.stringify(text.slice(0, 120))}`]);
    if (fixture.down && (ZERO.test(text) || (where.includes(' value') && text.trim() === '0'))) found.push(['count of 0', `${where} reads ${JSON.stringify(text.slice(0, 80))}`]);
  }
  if (!fixture.down) return found;
  for (const n of flat(snapshot.tree)) {
    if ((n.id === 'empty' || n.id === 'list-empty') && String(n.value ?? '') === 'idle') found.push(['calm while down', `the empty line ${n.id} reads calm (value idle)`]);
  }
  const node = flat(snapshot.tree).find((n) => n.id === page);
  if (node && !drawn({ tree: node, runs: [] }).some((x) => x.text.includes(HUB_DOWN))) found.push(['outage unsaid', `the page ${page} doesn't say "${HUB_DOWN}"`]);
  return found;
}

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
    const exited = new Promise((resolve) => this.child.once('exit', resolve));
    const timer = setTimeout(() => { try { process.kill(this.child.pid, 'SIGKILL'); } catch {} }, 5000);
    await exited;
    clearTimeout(timer);
  }
}

function envFor(dir) {
  const home = join(dir, 'h');
  const out = join(dir, 'out');
  mkdirSync(home, { recursive: true });
  mkdirSync(out, { recursive: true });
  const confirm = join(dir, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const vars = {};
  for (const [key, value] of Object.entries(process.env)) {
    if ((key.startsWith('DEEP_') && key !== 'DEEP_HUB_PLANT') || key.startsWith('XDG_')) continue;
    vars[key] = value;
  }
  Object.assign(vars, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C', DEEP_APP_TEST_CONFIRM: confirm });
  return { out, vars };
}

async function check(bin, fixture, size, theme, window, seen) {
  const dir = mkdtempSync(join(tmpdir(), 'quiet-check-'));
  const drive = new Drive(bin, envFor(dir));
  try {
    const ready = await drive.next(300_000);
    if (ready.ready !== true) throw Error(`deep-drive didn't start: ${JSON.stringify(ready).slice(0, 300)} ${drive.err.slice(-600)}`);
    await drive.call({ call: 'launch', launch: { ...fixture.launch, size, theme } });
    await drive.wait(1000);
    if (fixture.stop) await drive.call({ call: 'hub', hub: { state: 'stopped' } });
    if (fixture.down) await drive.wait(3000);
    const ids = recordIds(fixture.launch.fixture);
    const first = await drive.call({ call: 'see' });
    const pages = [[first.address ?? 'the window as it opens', first.snapshot]];
    const listed = flat(first.snapshot.tree).map((n) => (typeof n.id === 'string' ? /^(session|ask|project):([^:]+)$/.exec(n.id) : null)).filter(Boolean).map((m) => `${m[1]}/${m[2]}`);
    const addresses = [...new Set([...listed, ...sessionsOf(fixture.launch.fixture)])].filter((a) => a !== first.address);
    for (const address of addresses) {
      await drive.call({ call: 'open', open: { address } });
      await drive.wait(500);
      const seen = await drive.call({ call: 'see' });
      pages.push([address, seen.snapshot]);
    }
    seen.push(...pages.map(([page]) => `${fixture.name}: ${page}`));
    return pages.flatMap(([page, snapshot]) => judge(snapshot, page, fixture, ids).map(([rule, what]) => `${fixture.name} · page ${page} · window ${window} · ${theme} · rule ${rule}: ${what}. Fix: ${FIX[rule]}`));
  } finally {
    await drive.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  const { values } = parseArgs({ options: { drive: { type: 'string' }, theme: { type: 'string', default: 'light' }, window: { type: 'string', default: '1512x982' } } });
  const size = /^(\d+)x(\d+)$/.exec(values.window ?? '');
  if (!values.drive || !size || !['light', 'dark'].includes(values.theme)) {
    console.error('usage: node scripts/quiet-check.mjs --drive <deep-drive> --theme <light|dark> --window <WxH>');
    return 2;
  }
  const findings = [];
  const seen = [];
  for (const fixture of FIXTURES) {
    try {
      findings.push(...await check(values.drive, fixture, [Number(size[1]), Number(size[2])], values.theme, values.window, seen));
    } catch (error) {
      console.error(`BLOCKED quiet check: ${fixture.name} at window ${values.window} in ${values.theme}: ${error.message}`);
      return 2;
    }
  }
  for (const line of findings) console.log(line);
  console.log(`quiet check at window ${values.window} in ${values.theme}: ${findings.length} finding${findings.length === 1 ? '' : 's'} on ${seen.length} pages:\n  ${seen.join('\n  ')}`);
  return findings.length ? 1 : 0;
}

process.exitCode = await main();
