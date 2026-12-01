import { spawn } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const [bin, label, out] = process.argv.slice(2);
if (!bin || !label || !out) {
  console.error('use: node docs/evidence/1467/shoot.mjs <deep-drive> <before|after> <out folder>');
  process.exit(2);
}
const VIEW = {
  name: 'ext.evidence.commands',
  pages: [],
  commands: ['Open Settings', 'Open Sessions', 'Show Changes', 'Read Now', 'Changes Shown', 'Zoom In', 'Read'].map((name, at) => ({ name, action: `ext.evidence.c${at}` })),
};
const QUERIES = [['sesions', 'typo'], ['rn', 'initials'], ['cha sho', 'word-order'], ['sasionz', 'too-many-typos'], ['z', 'one-letter'], ['sesi', 'mid-word']];

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'dh1467-shoot-')));
const home = join(scratch, 'home');
const panel = join(scratch, 'panel');
mkdirSync(home, { recursive: true });
mkdirSync(out, { recursive: true });
cpSync(join(REPO, 'tests/acceptance/366/fixtures/stocks/panel'), panel, { recursive: true });

const child = spawn(bin, ['--out', join(scratch, 'drive')], {
  cwd: REPO,
  env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, LANG: 'en_US.UTF-8', TZ: 'UTC', TMPDIR: scratch },
  stdio: ['pipe', 'pipe', 'inherit'],
});
let buffer = '';
const waiting = [];
child.stdout.setEncoding('utf8').on('data', (d) => {
  buffer += d;
  for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
    const line = JSON.parse(buffer.slice(0, i));
    buffer = buffer.slice(i + 1);
    waiting.shift()?.(line);
  }
});
const next = () => new Promise((resolve) => waiting.push(resolve));
const FLICKS_PER_MS = 705_600;
let now = 0;
async function must(args) {
  const reply = next();
  child.stdin.write(`${JSON.stringify(args)}\n`);
  const got = await reply;
  if (got.ok !== true) throw new Error(`${args.call}: ${JSON.stringify(got).slice(0, 600)}`);
  now = got.t;
  return got;
}
const flatten = (n, into = []) => { into.push(n); for (const c of n.children ?? []) flatten(c, into); return into; };
async function listed() {
  const seen = await must({ call: 'see', see: { scope: 'window', include: ['roles', 'names', 'bounds'] } });
  return flatten(seen.snapshot.tree).filter((n) => n.role === 'list_box_option' && n.name).sort((a, b) => a.bounds[1] - b.bounds[1]).map((n) => n.name);
}
const settle = () => must({ call: 'wait_for', wait_for: { state: 'settled' } });
const pause = (ms) => must({ call: 'wait_for', wait_for: { t: now + ms * FLICKS_PER_MS } });
async function ask(text) {
  await must({ call: 'act', act: { kind: 'press', keys: 'cmd-k' } });
  await must({ call: 'act', act: { kind: 'press', keys: 'cmd-a' } });
  if (text) await must({ call: 'act', act: { kind: 'type', text } });
  await settle();
}
const shot = async (name) => copyFileSync((await must({ call: 'screenshot', screenshot: { target: 'window' } })).path, join(out, `${label}-${name}.png`));
const close = async () => { await must({ call: 'act', act: { kind: 'press', keys: 'escape' } }); await settle(); };

const table = {};
try {
  if ((await next()).ready !== true) throw new Error('deep-drive did not say ready');
  await must({ call: 'launch', launch: { from: 'fixture', panel, view: VIEW, size: [1100, 700], scale: 2, theme: 'light', clock: 'virtual' } });
  for (const [query, name] of QUERIES) {
    await ask(query);
    table[query] = await listed();
    await shot(name);
    await close();
  }
  await must({ call: 'act', act: { kind: 'press', keys: 'cmd-k' } });
  await settle();
  await must({ call: 'record', record: { action: 'start', fps: 10 } });
  await pause(800);
  for (const c of 'sesions') {
    await must({ call: 'act', act: { kind: 'type', text: c } });
    await settle();
    await pause(400);
  }
  await pause(1500);
  copyFileSync((await must({ call: 'record', record: { action: 'stop' } })).path, join(out, `${label}-typing-sesions.apng`));
  await close();
  writeFileSync(join(out, `${label}-table.json`), `${JSON.stringify(table, null, 2)}\n`);
  for (const [query, names] of Object.entries(table)) console.log(`${label} ${JSON.stringify(query)} → ${names.length ? names.join(' | ') : '(nothing)'}`);
} finally {
  child.stdin.end();
  await new Promise((resolve) => { const t = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 5000); child.on('exit', () => { clearTimeout(t); resolve(); }); });
  rmSync(scratch, { recursive: true, force: true });
}
