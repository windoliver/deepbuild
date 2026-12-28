import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { AC1 } from './helpers.ts';

const FOLDER = fileURLToPath(new URL('../../../formal/tla-perf/', import.meta.url));
const MODEL = 'CpuJobPoolAndPressure';
const INVARIANTS = ['ZeroPermanentTokenLeak', 'NoGreedyAllTokenStarvation', 'ZeroSyncEventLoopSysctl'];

function toolchain(): { java: string; jar: string } {
  const java = process.env.JAVA ?? 'java';
  const jar = process.env.TLA2TOOLS ?? '';
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java} (set JAVA to one): ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

it(`${AC1} TLC checks formal/tla-perf/${MODEL}.tla with its .cfg and finds 0 violations of ${INVARIANTS.join(', ')}`, () => {
  const spec = join(FOLDER, `${MODEL}.tla`);
  const cfg = join(FOLDER, `${MODEL}.cfg`);
  expect(existsSync(spec), `${spec} exists`).toBe(true);
  expect(existsSync(cfg), `${cfg} exists`).toBe(true);
  const text = readFileSync(spec, 'utf8');
  const config = readFileSync(cfg, 'utf8');
  expect(config, `${MODEL}.cfg has an INVARIANT section`).toMatch(/^\s*INVARIANTS?\b/m);
  const listed = config.slice(config.search(/^\s*INVARIANTS?\b/m));
  for (const name of INVARIANTS) {
    expect(text, `${MODEL}.tla defines ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*(\\([^)]*\\))?\\s*==`, 'm'));
    expect(listed, `${MODEL}.cfg checks ${name} as an invariant`).toMatch(new RegExp(`\\b${name}\\b`));
  }
  const { java, jar } = toolchain();
  const meta = mkdtempSync(join(tmpdir(), 'ac4578-tlc-'));
  try {
    const tlc = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', cfg, '-metadir', meta, '-workers', '1', '-cleanup', spec], { cwd: FOLDER, encoding: 'utf8', timeout: 280_000 });
    const out = `${tlc.stdout ?? ''}${tlc.stderr ?? ''}`;
    expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
    expect(out, `TLC completes with no error found:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
    expect(tlc.status, `TLC exits 0:\n${out.slice(-3000)}`).toBe(0);
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}, 300_000);
