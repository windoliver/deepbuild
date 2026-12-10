import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const AC = '#4414.cfa0f330';
const FOLDER = fileURLToPath(new URL('../../../formal/tla/', import.meta.url));
const MODEL = 'LeaseKernel';
const INVARIANTS = ['MutualExclusion', 'NoProjectionOverwrite', 'NoEarlyRelease'];

function toolchain(): { java: string; jar: string } {
  const java = process.env.JAVA ?? 'java';
  const jar = process.env.TLA2TOOLS ?? '';
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java} (set JAVA to one): ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

function runTlc(java: string, jar: string, cfg: string): { out: string; status: number | null } {
  const meta = mkdtempSync(join(tmpdir(), 'ac4414-tlc-'));
  try {
    const tlc = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', cfg, '-metadir', meta, '-workers', '1', '-cleanup', join(FOLDER, `${MODEL}.tla`)], { cwd: FOLDER, encoding: 'utf8', timeout: 100_000 });
    return { out: `${tlc.stdout ?? ''}${tlc.stderr ?? ''}`, status: tlc.status };
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}

it(`${AC} TLC checks formal/tla/${MODEL}.tla with its .cfg and finds 0 violations of ${INVARIANTS.join(', ')}`, () => {
  const spec = join(FOLDER, `${MODEL}.tla`);
  const cfg = join(FOLDER, `${MODEL}.cfg`);
  expect(existsSync(spec), `formal/tla/${MODEL}.tla exists`).toBe(true);
  expect(existsSync(cfg), `formal/tla/${MODEL}.cfg exists`).toBe(true);
  const text = readFileSync(spec, 'utf8');
  const config = readFileSync(cfg, 'utf8');
  expect(config, `${MODEL}.cfg has an INVARIANT section`).toMatch(/^\s*INVARIANTS?\b/m);
  for (const name of INVARIANTS) {
    expect(text, `${MODEL}.tla defines ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*(\\([^)]*\\))?\\s*==`, 'm'));
    expect(config, `${MODEL}.cfg checks ${name}`).toMatch(new RegExp(`\\b${name}\\b`));
  }
  const { java, jar } = toolchain();
  const { out, status } = runTlc(java, jar, cfg);
  expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
  expect(out, `TLC completes with no error found:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
  expect(status, `TLC exits 0:\n${out.slice(-3000)}`).toBe(0);
}, 120_000);

it(`${AC} TLC finds each of ${INVARIANTS.join(', ')} violated by some planted formal/tla/${MODEL}.<plant>.cfg beside the model`, () => {
  const plants = existsSync(FOLDER) ? readdirSync(FOLDER).filter((f) => f.startsWith(`${MODEL}.`) && f.endsWith('.cfg') && f !== `${MODEL}.cfg`).sort() : [];
  expect(plants.length, `formal/tla holds a planted ${MODEL}.<plant>.cfg`).toBeGreaterThan(0);
  const { java, jar } = toolchain();
  const violated = new Map<string, string[]>();
  for (const plant of plants) {
    const { out } = runTlc(java, jar, join(FOLDER, plant));
    const names = [...out.matchAll(/Invariant (\w+) is violated/g)].map((m) => m[1]!);
    expect(names.length, `TLC finds an invariant violated under ${plant}:\n${out.slice(-3000)}`).toBeGreaterThan(0);
    for (const name of names) violated.set(name, [...(violated.get(name) ?? []), plant]);
  }
  for (const name of INVARIANTS) expect(violated.get(name) ?? [], `some planted config makes TLC find ${name} violated, got ${JSON.stringify([...violated])}`).not.toEqual([]);
}, 900_000);
