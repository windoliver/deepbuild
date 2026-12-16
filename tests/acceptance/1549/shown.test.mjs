import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SUITE = fileURLToPath(new URL('./', import.meta.url));
const CRITERION = '#1549.be8d15e1';
const BIN = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive');
const OUT = join(REPO, 'target', 'acceptance', '1549');
const RECORDING = 'slow-scroll-scale-1.png';
const TASTE = join(SUITE, 'TASTE.json');
const SIZE = [480, 320];
const LISTS = ['uniform_list', 'list'];
const DY = 0.35;
const EVENTS = 200;
const WATCHED_ROW = 5;

const inconclusive = (why) => { throw new Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
const blocked = (why) => { throw new Error(`BLOCKED: ${why}`); };
const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

function buildDrive() {
  const args = ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive'];
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const r = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 3_600_000 });
  if (r.status !== 0 || !existsSync(BIN)) blocked(`cargo ${args.join(' ')} failed: ${r.error?.message ?? (r.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 6).join('\n')}`);
}

class Drive {
  constructor(dir) {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEEP_')));
    this.child = spawn(BIN, ['--out', join(dir, 'out')], { cwd: REPO, env: { ...env, HOME: join(dir, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] });
    this.buffer = '';
    this.stderr = '';
    this.waiting = [];
    this.exited = false;
    this.child.stdout.setEncoding('utf8').on('data', (d) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let line;
        try { line = JSON.parse(text); } catch { line = { unparsed: text.slice(0, 600) }; }
        this.waiting.shift()?.(line);
      }
    });
    this.child.stderr.setEncoding('utf8').on('data', (d) => { this.stderr = (this.stderr + d).slice(-4000); });
    this.child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }

  next(ms) {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  }

  async must(args, ms = 1_800_000) {
    const answer = this.next(ms);
    this.child.stdin.write(`${JSON.stringify(args)}\n`);
    const reply = await answer;
    if (reply.ok !== true) blocked(`deep-drive answered ${args.call} with ${JSON.stringify(reply).slice(0, 600)} ${this.stderr.slice(-600)}`);
    return reply;
  }

  async rowTops() {
    const reply = await this.must({ call: 'see', see: { include: ['roles', 'names', 'bounds'] } });
    const nodes = [];
    const walk = (node) => { nodes.push(node); for (const child of node.children ?? []) walk(child); };
    walk(reply.snapshot.tree);
    return Object.fromEntries(LISTS.map((list) => [list, nodes.find((n) => n.id === `${list}:${WATCHED_ROW}`)?.bounds?.[1]]));
  }

  async stop() {
    try { this.child.stdin.end(); } catch { }
    const deadline = Date.now() + 10_000;
    while (!this.exited && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    if (!this.exited && this.child.pid) try { process.kill(this.child.pid, 'SIGKILL'); } catch { }
  }
}

async function recordSlowScroll() {
  buildDrive();
  const dir = mkdtempSync(join(tmpdir(), 'dd1549-'));
  mkdirSync(join(dir, 'out'));
  mkdirSync(join(dir, 'home'));
  const drive = new Drive(dir);
  try {
    const ready = await drive.next(300_000);
    if (ready.ready !== true) blocked(`deep-drive didn't say {"ready": true}: ${JSON.stringify(ready).slice(0, 300)} ${drive.stderr.slice(-600)}`);
    const launched = await drive.must({ call: 'launch', launch: { frames: 'dirty', arm: 'lists', size: SIZE, scale: 1, read_back: 'off' } });
    assert.equal(launched.window?.scale, 1, `the lists arm opens at scale 1: ${JSON.stringify(launched).slice(0, 300)}`);
    const before = await drive.rowTops();
    await drive.must({ call: 'record', record: { action: 'start', fps: 30 } });
    for (const id of LISTS) await drive.must({ call: 'act', locator: { id }, act: { kind: 'wheel', dy: DY, events: EVENTS } });
    const stopped = await drive.must({ call: 'record', record: { action: 'stop' } });
    const after = await drive.rowTops();
    for (const list of LISTS) {
      assert.ok(typeof before[list] === 'number' && typeof after[list] === 'number', `${list}:${WATCHED_ROW} is on screen before and after the scroll: ${JSON.stringify({ before, after })}`);
      assert.ok(Math.abs(before[list] - after[list] - DY * EVENTS) <= 1, `${EVENTS} wheels of ${DY} pt move the ${list}'s rows ${DY * EVENTS} pt within a device px: ${list}:${WATCHED_ROW} went from ${before[list]} to ${after[list]}`);
    }
    if (typeof stopped.path !== 'string' || !existsSync(stopped.path)) inconclusive(`the replica wrote no recording: ${JSON.stringify(stopped).slice(0, 300)}`);
    mkdirSync(OUT, { recursive: true });
    copyFileSync(stopped.path, join(OUT, RECORDING));
    return sha256(join(OUT, RECORDING));
  } finally {
    await drive.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}

test(`${CRITERION} the check run records the lists arm's rows of text scrolled slowly at scale 1 into target/acceptance/1549 and reads PASS only from a recorded taste call on exactly that recording`, { timeout: 5_400_000 }, async () => {
  if (process.platform !== 'darwin') inconclusive(`the replica draws through Metal on macOS only; this is ${process.platform}`);
  const hash = await recordSlowScroll();
  const listed = `  target/acceptance/1549/${RECORDING}  ${hash}`;
  console.log(`${CRITERION}: the recording for the taste call:\n${listed}`);
  if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach the recording to the PR, show it in the session and record the call in tests/acceptance/1549/TASTE.json (README: The taste call)\n${listed}`);
  const call = JSON.parse(readFileSync(TASTE, 'utf8'));
  assert.equal(call.issue, 1549, 'TASTE.json: issue');
  assert.equal(call.criterion, CRITERION, 'TASTE.json: criterion');
  assert.ok(['looks_right', 'looks_wrong'].includes(call.verdict), `TASTE.json: verdict is looks_right or looks_wrong, got ${JSON.stringify(call.verdict)}`);
  assert.ok(typeof call.who === 'string' && call.who.trim() !== '', 'TASTE.json: who made the call');
  assert.ok(typeof call.when === 'string' && !Number.isNaN(Date.parse(call.when)), 'TASTE.json: when, an ISO 8601 time');
  const maker = call.maker ?? {};
  assert.ok(Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${JSON.stringify(call.maker)}`);
  if (call.files?.[RECORDING] !== hash || Object.keys(call.files ?? {}).length !== 1) inconclusive(`the recorded call is on another recording (${JSON.stringify(call.files)}); show this one:\n${listed}`);
  assert.equal(call.verdict, 'looks_right', `the taste call (${call.who}, ${call.when}) says the slow scroll doesn't look right: ${call.note ?? ''}`);
});
