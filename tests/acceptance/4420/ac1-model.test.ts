import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AC } from './helpers.ts';

const FOLDER = fileURLToPath(new URL('../../../formal/tla-trust/', import.meta.url));
const MODEL = 'RelayAndLearnedLayer';
const INVARIANTS = ['NoSeatSpoofing', 'StartAtMostOnce', 'BoundedRelayOutbox'] as const;
const PLANTED: readonly [string, (typeof INVARIANTS)[number], string][] = [
  ['skips-seat-check', 'NoSeatSpoofing', 'the relay forwards a frame whose player byte is not its sender\'s seat'],
  ['joins-after-start', 'StartAtMostOnce', 'the relay seats a join after start until the first frame is forwarded'],
  ['unbounded-outbox', 'BoundedRelayOutbox', 'the relay queues to a seat that stopped reading with no bound'],
];

function toolchain(): { java: string; jar: string } {
  const java = process.env['JAVA'] ?? 'java';
  const jar = process.env['TLA2TOOLS'] ?? '';
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java} (set JAVA to one): ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

function tlc(config: string): { out: string; status: number | null } {
  const { java, jar } = toolchain();
  const meta = mkdtempSync(join(tmpdir(), 'ac4420-tlc-'));
  try {
    const r = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', join(FOLDER, config), '-metadir', meta, '-workers', '1', '-cleanup', join(FOLDER, `${MODEL}.tla`)], { cwd: FOLDER, encoding: 'utf8', timeout: 300_000 });
    return { out: `${r.stdout ?? ''}${r.stderr ?? ''}`, status: r.status };
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}

describe(`${AC[1]} the hardened ${MODEL}.tla holds NoSeatSpoofing, StartAtMostOnce and BoundedRelayOutbox`, () => {
  it(`${AC[1]} TLC checks formal/tla-trust/${MODEL}.tla with its .cfg exhaustively and finds 0 violations of ${INVARIANTS.join(', ')}`, () => {
    const spec = readFileSync(join(FOLDER, `${MODEL}.tla`), 'utf8');
    const config = readFileSync(join(FOLDER, `${MODEL}.cfg`), 'utf8');
    for (const name of INVARIANTS) {
      expect(spec, `${MODEL}.tla defines ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*(\\([^)]*\\))?\\s*==`, 'm'));
      expect(config, `${MODEL}.cfg checks ${name}`).toMatch(new RegExp(`^\\s*INVARIANTS?\\b[\\s\\S]*\\b${name}\\b`, 'm'));
    }
    const { out, status } = tlc(`${MODEL}.cfg`);
    expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
    expect(out, `TLC explores the whole state space:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
    expect(out, `TLC counts the states it explored:\n${out.slice(-3000)}`).toMatch(/[1-9][\d,]* distinct states found/);
    expect(status, `TLC exits 0:\n${out.slice(-3000)}`).toBe(0);
  }, 320_000);

  for (const [planted, invariant, wrong] of PLANTED) {
    it(`${AC[1]} a planted config where ${wrong} (formal/tla-trust/${MODEL}.${planted}.cfg) makes TLC find ${invariant} violated`, () => {
      const cfg = `${MODEL}.${planted}.cfg`;
      expect(existsSync(join(FOLDER, cfg)), `${cfg} exists`).toBe(true);
      const { out } = tlc(cfg);
      expect(out, `TLC finds ${invariant} violated under ${cfg}:\n${out.slice(-3000)}`).toMatch(new RegExp(`Invariant ${invariant} is violated`));
    }, 320_000);
  }
});
