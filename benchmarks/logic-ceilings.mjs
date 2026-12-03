import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const bin = (name) => join(root, 'target', 'release', name);
const mode = process.argv[2];
if (!['step-ceilings', 'budget-kit'].includes(mode)) throw Error('usage: node benchmarks/logic-ceilings.mjs step-ceilings | budget-kit');

const build = spawnSync('cargo', ['build', '--locked', '--release', '--bin', 'deep-logic', '--bin', 'deep-show'], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) throw Error('cargo build failed');

function lines(path, args, input) {
  const out = spawnSync(path, args, { cwd: root, input: `${input.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (out.status !== 0) throw Error(`${path} exited ${out.status}: ${out.stderr.slice(-2000)}`);
  return out.stdout.trim().split('\n').map((line) => JSON.parse(line));
}

function show(calls) {
  const evidence = mkdtempSync(join(tmpdir(), 'logic-ceilings-'));
  try {
    const [out] = lines(bin('deep-show'), ['run'], [{ evidence, calls }]);
    if (!out?.ok || out.replies?.length !== calls.length) throw Error(`deep-show run answered ${JSON.stringify(out).slice(0, 600)}`);
    return out.replies;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function pieceOf(document) {
  const assets = {};
  const items = {};
  for (const [id, item] of Object.entries(document.items ?? {})) {
    if (item?.kind !== 'logic@1' || typeof item.params !== 'object') continue;
    const { wasm, ...params } = item.params;
    if (typeof wasm === 'string') {
      params.program = createHash('sha256').update(Buffer.from(wasm, 'base64')).digest('hex');
      assets[params.program] = wasm;
    }
    items[id] = { kind: 'logic@1', params };
  }
  return { seed: document.seed ?? 0, ...(document.class ? { class: document.class } : {}), assets, items };
}

if (mode === 'step-ceilings') {
  const replies = show(Array.from({ length: 200 }, () => ({ call: 'deep_kinds', op: 'step_ceilings' })));
  const bad = replies.find((r) => typeof r?.step_ceilings !== 'object');
  if (bad) throw Error(`step_ceilings answered ${JSON.stringify(bad).slice(0, 600)}`);
  console.log(JSON.stringify({ mode, replies: replies.length, table: replies[0].step_ceilings['60'] }));
} else {
  const [listed] = show([{ call: 'fixtures' }]);
  const fixtures = (listed?.fixtures ?? []).filter((f) => f?.module === 'logic' && typeof f.document === 'object');
  if (!fixtures.length) throw Error(`the fixtures call lists no logic fixture: ${JSON.stringify(listed).slice(0, 600)}`);
  const replies = lines(bin('deep-logic'), [], fixtures.map((f) => ({ call: 'budget', piece: pieceOf(f.document), track: [], steps: 120, on: ['app', 'web'] })));
  const bad = replies.find((r) => r?.kind !== 'logic.budget');
  if (bad) throw Error(`logic.budget answered ${JSON.stringify(bad).slice(0, 600)}`);
  console.log(JSON.stringify({ mode, fixtures: Object.fromEntries(fixtures.map((f, i) => [f.name, replies[i].verdict])) }));
}
