import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const AC = '#4478.92fb8c7d';
const FOLDER = fileURLToPath(new URL('../../../formal/tla-ext/', import.meta.url));
const MODEL = 'PackRegistryAndHotReload';
const INVARIANTS = ['NoPermanentPackStuckCache', 'PackDiskIntegrityVerified', 'CrashCircuitBreakerProtectsCore'];

function toolchain(): { java: string; jar: string } {
  const java = process.env.JAVA ?? 'java';
  const jar = process.env.TLA2TOOLS ?? '';
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java} (set JAVA to one): ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

it(`${AC} TLC checks formal/tla-ext/${MODEL}.tla with its .cfg and finds 0 violations of ${INVARIANTS.join(', ')}`, () => {
  const spec = join(FOLDER, `${MODEL}.tla`);
  const cfg = join(FOLDER, `${MODEL}.cfg`);
  expect(existsSync(spec), `${spec} exists`).toBe(true);
  expect(existsSync(cfg), `${cfg} exists`).toBe(true);
  const text = readFileSync(spec, 'utf8');
  const config = readFileSync(cfg, 'utf8');
  expect(text, `${MODEL}.tla defines Init`).toMatch(/^\s*Init\s*==/m);
  expect(text, `${MODEL}.tla defines Next`).toMatch(/^\s*Next\s*==/m);
  expect(config, `${MODEL}.cfg has an INVARIANT section`).toMatch(/^\s*INVARIANTS?\b/m);
  for (const name of INVARIANTS) {
    expect(text, `${MODEL}.tla defines ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*(\\([^)]*\\))?\\s*==`, 'm'));
    expect(config, `${MODEL}.cfg checks ${name}`).toMatch(new RegExp(`\\b${name}\\b`));
  }
  const { java, jar } = toolchain();
  const meta = mkdtempSync('/tmp/dh4478-tlc-');
  try {
    const tlc = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', cfg, '-metadir', meta, '-workers', '1', '-cleanup', spec], { cwd: FOLDER, encoding: 'utf8', timeout: 100_000 });
    const out = `${tlc.stdout ?? ''}${tlc.stderr ?? ''}`;
    expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
    expect(out, `TLC completes with no error found:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
    expect(out, `TLC explores more than the initial state:\n${out.slice(-3000)}`).toMatch(/(\d+) distinct states found/);
    expect(Number(/(\d+) distinct states found/.exec(out)?.[1] ?? 0), 'distinct states').toBeGreaterThan(1);
    expect(tlc.status, `TLC exits 0:\n${out.slice(-3000)}`).toBe(0);
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}, 120_000);
