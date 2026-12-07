import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const AC = '#4419.3f202bc5';
const FOLDER = fileURLToPath(new URL('../../../formal/tla-canvas/', import.meta.url));
const MODEL = 'CanvasMergeAndUndo';
const INVARIANTS = ['NoParentCycleInCleanMerge', 'NoDanglingRefInCleanMerge', 'NoSilentRequiresConflictDrop', 'NoCrossLayerOwnershipViolation'];
const PLANTED: [string, string[]][] = [
  ['no-check', ['NoParentCycleInCleanMerge', 'NoDanglingRefInCleanMerge']],
  ['whole-requires', ['NoSilentRequiresConflictDrop']],
  ['no-owner', ['NoCrossLayerOwnershipViolation']],
];

function toolchain(): { java: string; jar: string } {
  const java = process.env.JAVA ?? '';
  const jar = process.env.TLA2TOOLS ?? '';
  if (!java) throw Error('BLOCKED: JAVA is unset: set it to a Java 11+ runtime');
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java}: ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

function tlc(cfg: string): { out: string; status: number | null } {
  const { java, jar } = toolchain();
  const meta = mkdtempSync('/tmp/dh4419-tlc-');
  try {
    const run = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', cfg, '-metadir', meta, '-workers', '1', '-cleanup', join(FOLDER, `${MODEL}.tla`)], { cwd: FOLDER, encoding: 'utf8', timeout: 100_000 });
    return { out: `${run.stdout ?? ''}${run.stderr ?? ''}`, status: run.status };
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}

it(`${AC} TLC checks formal/tla-canvas/${MODEL}.tla with its .cfg exhaustively and finds 0 violations of ${INVARIANTS.join(', ')}`, () => {
  const spec = join(FOLDER, `${MODEL}.tla`);
  const cfg = join(FOLDER, `${MODEL}.cfg`);
  expect(existsSync(spec), `${spec} exists`).toBe(true);
  expect(existsSync(cfg), `${cfg} exists`).toBe(true);
  const text = readFileSync(spec, 'utf8');
  const config = readFileSync(cfg, 'utf8');
  expect(config, `${MODEL}.cfg has an INVARIANT section`).toMatch(/^\s*INVARIANTS?\b/m);
  for (const name of INVARIANTS) {
    expect(text, `${MODEL}.tla defines ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*(\\([^)]*\\))?\\s*==`, 'm'));
    expect(config, `${MODEL}.cfg checks ${name}`).toMatch(new RegExp(`\\b${name}\\b`));
  }
  const { out, status } = tlc(cfg);
  expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
  expect(out, `TLC completes with no error found:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
  expect(status, `TLC exits 0:\n${out.slice(-3000)}`).toBe(0);
}, 120_000);

it(`${AC} TLC reports each planted merger's invariant violated: no-check a parent cycle or dangling reference, whole-requires a dropped requires conflict, no-owner a cross-layer write`, () => {
  for (const [name, broken] of PLANTED) {
    const cfg = join(FOLDER, `${MODEL}.${name}.cfg`);
    expect(existsSync(cfg), `${cfg} exists`).toBe(true);
    const { out } = tlc(cfg);
    const violated = [...out.matchAll(/Invariant (\w+) is violated/g)].map(([, invariant]) => invariant);
    expect(violated.length, `${name}: TLC reports an invariant violated:\n${out.slice(-3000)}`).toBeGreaterThan(0);
    expect(broken, `${name}: the violated invariant is ${broken.join(' or ')}:\n${out.slice(-3000)}`).toContain(violated[0]);
  }
}, 400_000);
