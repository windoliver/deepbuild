import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const AC = '#4579.37d2f9df';
const FOLDER = fileURLToPath(new URL('../../../formal/tla-perf/', import.meta.url));
const MODEL = 'HostMemoryAndSoakBounds';
const INVARIANTS = ['BoundedScrubWindow', 'WindowedScrubEqualsWhole', 'BoundedSoakMaps'];
const PLANTED = [
  ['whole-buffer', 'BoundedScrubWindow'],
  ['no-carry', 'WindowedScrubEqualsWhole'],
  ['unbounded-map', 'BoundedSoakMaps'],
] as const;

function toolchain(): { java: string; jar: string } {
  const java = process.env.JAVA ?? 'java';
  const jar = process.env.TLA2TOOLS ?? '';
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java} (set JAVA to one): ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

function tlc(cfg: string): { status: number | null; out: string } {
  const { java, jar } = toolchain();
  const meta = mkdtempSync(join(tmpdir(), 'ac4579-tlc-'));
  try {
    const run = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', cfg, '-metadir', meta, '-workers', '1', '-cleanup', join(FOLDER, `${MODEL}.tla`)], { cwd: FOLDER, encoding: 'utf8', timeout: 100_000, maxBuffer: 64 * 1024 * 1024 });
    return { status: run.status, out: `${run.stdout ?? ''}${run.stderr ?? ''}` };
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}

it(`${AC} TLC checks formal/tla-perf/${MODEL}.tla with ${MODEL}.cfg and finds 0 violations of ${INVARIANTS.join(', ')}`, () => {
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
  const run = tlc(cfg);
  expect(run.out, `TLC reports no violation:\n${run.out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
  expect(run.out, `TLC completes with no error found:\n${run.out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
  expect(run.status, `TLC exits 0:\n${run.out.slice(-3000)}`).toBe(0);
}, 120_000);

it(`${AC} each of ${MODEL}.whole-buffer.cfg, .no-carry.cfg and .unbounded-map.cfg violates BoundedScrubWindow, WindowedScrubEqualsWhole and BoundedSoakMaps in turn`, () => {
  for (const [plant, invariant] of PLANTED) {
    const cfg = join(FOLDER, `${MODEL}.${plant}.cfg`);
    expect(existsSync(cfg), `${cfg} exists`).toBe(true);
    expect(readFileSync(cfg, 'utf8'), `${MODEL}.${plant}.cfg checks ${invariant}`).toMatch(new RegExp(`\\b${invariant}\\b`));
    const run = tlc(cfg);
    expect(run.out, `TLC finds ${invariant} violated under ${MODEL}.${plant}.cfg:\n${run.out.slice(-3000)}`).toMatch(new RegExp(`Invariant ${invariant} is violated`));
  }
}, 330_000);
