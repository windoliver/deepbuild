import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const AC = 'AC1 #4469.7093c578';
const FOLDER = fileURLToPath(new URL('../../../formal/tla/', import.meta.url));
const MODEL = 'MultiDeviceAndChannels';
const INVARIANTS = ['SingleUseInviteAtomic', 'ImmediateRevocationDisconnect', 'NoDuplicateChannelSendOnRestart'];

function toolchain(): { java: string; jar: string } {
  const java = process.env.JAVA ?? '';
  const jar = process.env.TLA2TOOLS ?? '';
  if (!java) throw Error('BLOCKED: JAVA is unset: set it to a Java 11+ runtime');
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java}: ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

it(`${AC} TLC checks formal/tla/${MODEL}.tla with its .cfg and finds 0 violations of ${INVARIANTS.join(', ')}`, () => {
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
  const { java, jar } = toolchain();
  const meta = mkdtempSync(join(tmpdir(), 'ac4469-tlc-'));
  try {
    const tlc = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', cfg, '-metadir', meta, '-workers', '1', '-cleanup', spec], { cwd: FOLDER, encoding: 'utf8', timeout: 300_000 });
    const out = `${tlc.stdout ?? ''}${tlc.stderr ?? ''}`;
    expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
    expect(out, `TLC completes with no error found:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
    expect(tlc.status, `TLC exits 0:\n${out.slice(-3000)}`).toBe(0);
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}, 330_000);
