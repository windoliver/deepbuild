import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { AC } from './criteria.ts';

const FOLDER = fileURLToPath(new URL('../../../formal/tla/', import.meta.url));
const MODEL = 'AgentToolDiscoverability';
const INVARIANTS = ['LeanCoreTokenBudget', 'ListedOnRequest'];

function toolchain(): { java: string; jar: string } {
  const java = process.env.JAVA ?? 'java';
  const jar = process.env.TLA2TOOLS ?? '';
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java} (set JAVA to one): ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

function tlc(config: string): string {
  const { java, jar } = toolchain();
  const meta = mkdtempSync(join(tmpdir(), 'ac5284-tlc-'));
  try {
    const run = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', config, '-metadir', meta, '-noGenerateSpecTE', '-workers', '1', '-cleanup', `${MODEL}.tla`], { cwd: FOLDER, encoding: 'utf8', timeout: 200_000 });
    return `exit ${run.status}\n${run.stdout ?? ''}${run.stderr ?? ''}`;
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}

const configText = (config: string): string => readFileSync(join(FOLDER, config), 'utf8');

it(`${AC.model} formal/tla/${MODEL}.tla defines ${INVARIANTS.join(' and ')}, its .cfg checks them, and TLC finds 0 violations`, { timeout: 240_000 }, () => {
  const text = readFileSync(join(FOLDER, `${MODEL}.tla`), 'utf8');
  for (const name of INVARIANTS) {
    expect(text, `${MODEL}.tla defines ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*(\\([^)]*\\))?\\s*==`, 'm'));
    expect(configText(`${MODEL}.cfg`), `${MODEL}.cfg checks ${name}`).toMatch(new RegExp(`\\b${name}\\b`));
  }
  const out = tlc(`${MODEL}.cfg`);
  expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|TLC threw/);
  expect(out, `TLC completes with no error found:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
  expect(out, `TLC exits 0:\n${out.slice(-3000)}`).toMatch(/^exit 0\n/);
});

it(`${AC.model} a planted ${MODEL} config whose start lists every group violates LeanCoreTokenBudget under TLC`, { timeout: 600_000 }, () => {
  const planted = readdirSync(FOLDER).filter((file) => file.startsWith(`${MODEL}.`) && file.endsWith('.cfg') && file !== `${MODEL}.cfg` && /\bLeanCoreTokenBudget\b/.test(configText(file)));
  expect(planted, `a planted ${MODEL}.*.cfg checks LeanCoreTokenBudget`).not.toEqual([]);
  const outcomes = planted.map((config) => ({ config, out: tlc(config) }));
  const violating = outcomes.filter(({ out }) => /Invariant LeanCoreTokenBudget is violated/.test(out)).map(({ config }) => config);
  expect(violating, outcomes.map(({ config, out }) => `${config}:\n${out.slice(-1500)}`).join('\n\n')).not.toEqual([]);
});
