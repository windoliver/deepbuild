import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));

export const SHIPPED = [
  'building', 'cells', 'core', 'data', 'effects', 'export', 'geo', 'graph', 'input', 'logic', 'look', 'loop',
  'marks2d', 'media', 'motion', 'net', 'physics', 'popup', 'record', 'sandbox', 'scene3d', 'sheet', 'text', 'vector',
];

function run(calls) {
  const bin = process.env.DEEP_BIN_DIR;
  if (!bin) throw Error('the kit did not run: DEEP_BIN_DIR names no folder holding deep-show');
  const evidence = mkdtempSync(join(tmpdir(), 'deep-1895-kit-'));
  try {
    const r = spawnSync(join(bin, 'deep-show'), ['run'], { cwd: root, input: `${JSON.stringify({ evidence, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    if (r.error || r.status !== 0) throw Error(`the kit did not run: deep-show run ${r.error ? r.error.message : `exited ${r.status} (${r.signal ?? 'no signal'})`}: ${String(r.stdout ?? '').slice(0, 2000)} ${String(r.stderr ?? '').slice(-2000)}`);
    const answer = JSON.parse(r.stdout.trim().split('\n')[0]);
    if (answer?.ok !== true || !Array.isArray(answer.replies) || answer.replies.length !== calls.length) throw Error(`the kit did not run: deep-show refused it: ${JSON.stringify(answer).slice(0, 2000)}`);
    for (const reply of answer.replies) if (typeof reply?.verdict !== 'string' || !Array.isArray(reply.modules)) throw Error(`the kit did not run: a reply with no verdict or modules: ${JSON.stringify(reply).slice(0, 2000)}`);
    return answer.replies;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export function kitPasses(module) {
  const [listing, kit] = run([{ call: 'kit', parts: [] }, { call: 'kit', modules: [module] }]);
  assert.deepEqual(listing.modules.map((m) => m.module).sort(), SHIPPED, 'the kit proves the shipped set these files split among them, no module more or less');
  const failures = kit.modules.flatMap((m) => [...(m.failures ?? []), ...(m.parts ?? []).flatMap((p) => p.failures ?? [])]).slice(0, 8);
  assert.deepEqual(
    { verdict: kit.verdict, modules: kit.modules.map((m) => [m.module, m.verdict]) },
    { verdict: 'PASS', modules: [[module, 'PASS']] },
    `the canvas kit over ${module} (seed ${kit.seed}): ${failures.map((f) => JSON.stringify(f)).join(' ')}`,
  );
}
