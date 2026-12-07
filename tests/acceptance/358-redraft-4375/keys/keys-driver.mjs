import { AssertionError } from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { rmSync } from 'node:fs';
import { appWithRuntime, root } from '../runtime.mjs';
import { drawValues, INSERT_AT, REBUILDS, rowText, writeKeysPanel } from './keys-panel.mjs';

const REPLY_MS = 60_000;
const blocked = (why) => new AssertionError({ message: `BLOCKED: ${why}` });

class Check {
  constructor(argv) {
    this.lines = [];
    this.waiting = null;
    this.buffer = '';
    this.stderr = '';
    this.child = spawn(argv[0], argv.slice(1), { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
    this.exited = new Promise((resolve) => {
      this.child.on('error', (e) => { this.failure = blocked(`${argv[0]} did not start: ${e.message}`); this.wake(); resolve({ code: null }); });
      this.child.on('close', (code) => { this.closed = true; this.wake(); resolve({ code }); });
    });
    this.child.stdin.on('error', () => {});
    this.child.stderr.on('data', (d) => { this.stderr = (this.stderr + d).slice(-800); });
    this.child.stdout.on('data', (d) => {
      this.buffer += d;
      const parts = this.buffer.split('\n');
      this.buffer = parts.pop();
      this.lines.push(...parts.filter((l) => l.trim() !== ''));
      this.wake();
    });
  }

  wake() { const w = this.waiting; this.waiting = null; w?.(); }

  async next(what) {
    const deadline = Date.now() + REPLY_MS;
    while (this.lines.length === 0) {
      if (this.failure) throw this.failure;
      if (this.closed) throw blocked(`the check exited before answering ${what}: ${this.stderr}`);
      const left = deadline - Date.now();
      if (left <= 0) throw blocked(`no reply to ${what} in ${REPLY_MS} ms: ${this.stderr}`);
      await new Promise((resolve) => {
        const t = setTimeout(resolve, left);
        this.waiting = () => { clearTimeout(t); resolve(); };
      });
    }
    const line = this.lines.shift();
    try { return JSON.parse(line); } catch { throw new Error(`the reply to ${what} is not JSON: ${line.slice(0, 200)}`); }
  }

  async send(command) {
    this.child.stdin.write(`${JSON.stringify(command)}\n`);
    const what = JSON.stringify(command);
    const reply = await this.next(what);
    if (reply?.ok !== true) throw new Error(`the check refused ${what}: ${JSON.stringify(reply).slice(0, 300)}`);
    return reply;
  }

  async finish() {
    this.child.stdin.end();
    const timer = setTimeout(() => this.child.kill('SIGKILL'), REPLY_MS);
    const { code } = await this.exited;
    clearTimeout(timer);
    return code;
  }
}

export async function drive(which, until = REBUILDS) {
  const app = appWithRuntime();
  const v = drawValues();
  const panel = writeKeysPanel(v);
  const check = new Check([app, 'panel-keys', '--panel', panel, ...(which === 'planted' ? ['--match-by-position'] : [])]);
  try {
    const ready = await check.next('the start');
    const checkPid = check.child.pid;
    const steps = [];
    let index = v.startIndex;
    let value = [];
    let caret = 0;
    let composition = null;
    const insert = (text) => {
      const points = [...text];
      value = [...value.slice(0, caret), ...points, ...value.slice(caret)];
      caret += points.length;
    };
    const alphabet = [...'abcdefghijklmnopqrstuvwxyz0123456789é'];
    const char = () => alphabet[randomInt(alphabet.length)];
    const composing = [...'かきくけこ'];
    const kana = () => composing[randomInt(composing.length)];

    await check.send({ cmd: 'scroll', element: v.list, dy_px: index * v.rowH });
    await check.send({ cmd: 'focus', element: v.field });
    await check.send({ cmd: 'fold', element: v.foldOpen, open: true });

    for (let n = 1; n <= until; n += 1) {
      let delta = randomInt(1, 4) * (randomInt(2) ? 1 : -1);
      if (index + delta < 200) delta = Math.abs(delta);
      if (index + delta > 900) delta = -Math.abs(delta);
      await check.send({ cmd: 'scroll', element: v.list, dy_px: delta * v.rowH });
      index += delta;

      if (n === 48) { composition = kana(); await check.send({ cmd: 'compose', text: composition }); }
      else if (n === 49) { composition += kana(); await check.send({ cmd: 'compose', text: composition }); }
      else if (n === 53) {
        const text = kana();
        await check.send({ cmd: 'commit', text });
        insert(text);
        composition = null;
      } else if (composition === null) {
        const c = char();
        await check.send({ cmd: 'type', text: c });
        insert(c);
        if (n === 17) { await check.send({ cmd: 'caret_left', count: 3 }); caret -= 3; }
      }

      const before = { index, anchor: (n > INSERT_AT ? v.after : v.before)[index] };
      const reply = await check.send({ cmd: 'rebuild' });
      if (n === INSERT_AT) index += 1;
      const rows = n >= INSERT_AT ? v.after : v.before;
      steps.push({ n, before, reply, expected: { index, anchor: rows[index], offset: index * v.rowH, value: value.join(''), caret, composition } });
    }
    const report = await check.send({ cmd: 'report' });
    const exit = await check.finish();
    return { v, ready, checkPid, steps, report, exit };
  } finally {
    if (check.child.exitCode === null && !check.closed) check.child.kill('SIGKILL');
    rmSync(panel, { recursive: true, force: true });
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function scrollProblems(v, { n, reply, expected }) {
  const problems = [];
  const at = `rebuild ${n}`;
  if (reply.rebuilds !== n) problems.push(`${at}: the check counted ${reply.rebuilds} rebuilds`);
  if (reply.scroll?.anchor_key !== expected.anchor) problems.push(`${at}: the scroll is anchored to ${reply.scroll?.anchor_key}, not ${expected.anchor}`);
  if (reply.scroll?.offset_px !== expected.offset) problems.push(`${at}: the scroll offset of ${expected.anchor} is ${reply.scroll?.offset_px}, not ${expected.offset}`);
  problems.push(...visibleProblems(v, n, reply, expected.index));
  return problems;
}

export function visibleProblems(v, n, reply, index) {
  const rows = n >= INSERT_AT ? v.after : v.before;
  const visible = reply.visible;
  const at = `rebuild ${n}`;
  if (!Array.isArray(visible)) return [`${at}: the reply has no visible rows`];
  const fits = v.listH / v.rowH;
  if (visible.length < Math.floor(fits) || visible.length > Math.ceil(fits) + 1) return [`${at}: ${visible.length} rows visible, in a list that fits ${fits.toFixed(1)}`];
  const wanted = rows.slice(index, index + visible.length).map((key) => ({ key, text: rowText(v, key, n) }));
  return same(visible, wanted) ? [] : [`${at}: the visible rows are ${JSON.stringify(visible.slice(0, 2))}…, not ${JSON.stringify(wanted.slice(0, 2))}…`];
}

export function fieldProblems(v, { n, reply, expected }) {
  const problems = [];
  const at = `rebuild ${n}`;
  if (reply.focus_key !== v.field) problems.push(`${at}: focus is on ${reply.focus_key}, not ${v.field}`);
  if (reply.field?.key !== v.field) problems.push(`${at}: the field reported is ${reply.field?.key}, not ${v.field}`);
  if (reply.field?.value !== expected.value) problems.push(`${at}: ${v.field} holds ${JSON.stringify(reply.field?.value)}, not ${JSON.stringify(expected.value)}`);
  if (reply.field?.caret !== expected.caret) problems.push(`${at}: the caret of ${v.field} is at ${reply.field?.caret}, not ${expected.caret}`);
  const composition = expected.composition === null ? null : { key: v.field, text: expected.composition };
  if (reply.composition === undefined || !same(reply.composition, composition)) problems.push(`${at}: the composition is ${JSON.stringify(reply.composition)}, not ${JSON.stringify(composition)}`);
  return problems;
}

export function foldProblems(v, { n, reply }) {
  return same(reply.open_folds, [v.foldOpen]) ? [] : [`rebuild ${n}: the open folds are ${JSON.stringify(reply.open_folds)}, not [${v.foldOpen}]`];
}
