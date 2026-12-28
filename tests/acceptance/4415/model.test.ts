import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { AC } from './helpers.ts';

const FOLDER = fileURLToPath(new URL('../../../formal/tla/', import.meta.url));
const MODEL = 'LandingInTurn';
const INVARIANTS = ['NeverLandFailOrInvalid', 'NoUnjudgedTreeOnMain', 'RepoWidePauseAcrossWorktrees', 'NoLostIssueCloseOnCrash'];

function toolchain(): { java: string; jar: string } {
  const java = process.env.JAVA ?? 'java';
  const jar = process.env.TLA2TOOLS ?? '';
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java} (set JAVA to one): ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

function tlc(cfg: string): { out: string; status: number | null } {
  const { java, jar } = toolchain();
  const meta = mkdtempSync(join(tmpdir(), 'ac4415-tlc-'));
  try {
    const r = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', cfg, '-metadir', meta, '-workers', '1', '-cleanup', join(FOLDER, `${MODEL}.tla`)], { cwd: FOLDER, encoding: 'utf8', timeout: 200_000 });
    return { out: `${r.stdout ?? ''}${r.stderr ?? ''}`, status: r.status };
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}

it(`${AC.model} TLC checks formal/tla/${MODEL}.tla with its .cfg exhaustively and finds 0 violations of ${INVARIANTS.join(', ')}`, () => {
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
  const { out, status } = tlc(cfg);
  expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
  expect(out, `TLC completes with no error found:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
  expect(status, `TLC exits 0:\n${out.slice(-3000)}`).toBe(0);
}, 300_000);

it(`${AC.model} each of ${INVARIANTS.join(', ')} is found violated by TLC under a planted formal/tla/${MODEL}.<twin>.cfg, so the 0 is no empty model's`, () => {
  const twins = existsSync(FOLDER) ? readdirSync(FOLDER).filter((f) => f.startsWith(`${MODEL}.`) && f.endsWith('.cfg') && f !== `${MODEL}.cfg`) : [];
  expect(twins.length, `formal/tla holds ${MODEL}.<twin>.cfg files planting the wrong programs`).toBeGreaterThan(0);
  const violated = new Map<string, string>();
  for (const twin of twins) {
    const { out } = tlc(join(FOLDER, twin));
    for (const name of INVARIANTS) if (new RegExp(`Invariant ${name} is violated`).test(out)) violated.set(name, twin);
  }
  for (const name of INVARIANTS) expect(violated.get(name), `some planted ${MODEL}.<twin>.cfg makes TLC report \`Invariant ${name} is violated\`; violated: ${JSON.stringify(Object.fromEntries(violated))}`).toBeDefined();
}, 1_200_000);
