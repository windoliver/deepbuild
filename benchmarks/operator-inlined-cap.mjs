import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint } from '../scripts/benchmark.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const BODY = 127;
const salt = ((process.pid * 7919 + Date.now()) % 100000) / 1e9;

function chain() {
  const steps = {};
  let at = 'x';
  for (let k = 0; k < BODY - 1; k++) {
    steps[`s${k}`] = k % 2 === 0
      ? { op: 'mul@1', args: { a: at, b: 0.9999 + salt } }
      : { op: 'add@1', args: { a: at, b: 0.0001 + k * 1e-7 } };
    at = `s${k}`;
  }
  steps.y = { op: 'clamp@1', args: { x: at, lo: 0, hi: 1 } };
  return { about: 'A chain of multiply-adds, the inlined cap\'s body.', ports: { in: { x: 'f32' }, out: { y: 'f32' } }, steps };
}

function operator(id, total) {
  const calls = Math.floor((total - 3) / BODY);
  const steps = { u: { op: 'uv0@1', args: {} }, x: { op: 'split@1', args: { x: 'u', pick: 'x' } } };
  let at = 'x';
  for (let k = 0; k < calls; k++) {
    steps[`c${k}`] = { op: 'use@1', args: { name: 'cap.chain@1', x: at } };
    at = `c${k}.y`;
  }
  for (let k = 0; k < total - calls * BODY - 3; k++) {
    steps[`a${k}`] = { op: 'add@1', args: { a: at, b: 0.001 } };
    at = `a${k}`;
  }
  steps.out = { op: 'compose@1', args: { x: at, y: at, z: at } };
  return { id, kind: 'material', origin: 'composed', about: `A material of ${total} inlined steps.`, inputs: {}, steps,
    outputs: { base_color: 'out' }, cost: { ns_per_px: 1000 } };
}

function checked(out, calls) {
  const ran = spawnSync(join(root, 'target', 'debug', 'deep-gpu'), ['run'], { input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (ran.status !== 0) throw Error(`deep-gpu run exited ${ran.status}: ${ran.stderr}`);
  return JSON.parse(ran.stdout.trim().split('\n')[0]).replies;
}

const out = mkdtempSync(join(tmpdir(), 'deep-operator-inlined-cap-'));
try {
  const dir = join(out, 'cap-1.0.0');
  mkdirSync(dir);
  writeFileSync(join(dir, 'pack.json'), JSON.stringify({ name: 'cap', version: '1.0.0', license: 'Apache-2.0', description: 'cap@1: one step function.',
    requires: { core: '>=0.0.0', modules: { effects: '>=0.0.0' } }, functions: { 'cap.chain@1': chain() }, operators: {} }));
  const packs = [{ id: 'deepbuild/cap', dir }];
  const [probe] = checked(out, [{ call: 'check_operator', operator: operator('cap-probe', 130), packs }]);
  const cap = probe.limits?.inlined_steps;
  if (!Number.isInteger(cap)) throw Error(`the check gives no inlined cap: ${JSON.stringify(probe).slice(0, 2000)}`);
  const [, reply] = checked(out, [{ call: 'check_operator', operator: operator('cap-warm', 130), packs }, { call: 'check_operator', operator: operator('inlined-cap', cap), packs }]);
  if (reply.outcome !== 'accepted' || !reply.reached?.pipeline) throw Error(`the ${cap}-step material wasn't compiled: ${JSON.stringify(reply).slice(0, 2000)}`);
  if (typeof reply.timing?.thread !== 'string' || reply.timing.thread === reply.timing.ui_thread) throw Error(`the compile ran on the UI thread: ${JSON.stringify(reply.timing)}`);
  console.log(JSON.stringify({ task: 'operator-inlined-cap', fingerprint: fingerprint(), compile_ms: reply.timing.compile_ms, inlined_steps: reply.limits?.inlined_steps }));
} finally {
  rmSync(out, { recursive: true, force: true });
}
