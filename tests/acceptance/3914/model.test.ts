import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const FOLDER = fileURLToPath(new URL('../../../specs/', import.meta.url));
const MODEL = 'SocketRoles';
const SPEC = join(FOLDER, `${MODEL}.tla`);
const DESIGNED = join(FOLDER, `${MODEL}.designed.cfg`);
const INVARIANTS = ['NoUnhookedExec', 'AppRoleSeparated'];
const PLANTED = [
  ['run-start-outside', 'NoUnhookedExec'],
  ['app-control-token', 'AppRoleSeparated'],
] as const;
const KEYWORDS = /^(CONSTANTS?|INIT|NEXT|SPECIFICATION|INVARIANTS?|PROPERTY|PROPERTIES|CONSTRAINTS?|ACTION_CONSTRAINTS?|SYMMETRY|VIEW|CHECK_DEADLOCK|POSTCONDITION|ALIAS)$/;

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
  const meta = mkdtempSync(join(tmpdir(), 'ac3914-tlc-'));
  try {
    const run = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', cfg, '-metadir', meta, '-workers', '1', '-cleanup', SPEC], { cwd: FOLDER, encoding: 'utf8', timeout: 120_000, maxBuffer: 64 * 1024 * 1024 }); // deadline: TLC on a small model, so a hang fails
    return { status: run.status, out: `${run.stdout ?? ''}${run.stderr ?? ''}` };
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}

function sections(config: string): Map<string, string[]> {
  const words = config.replace(/\(\*[\s\S]*?\*\)/g, ' ').replace(/\\\*.*$/gm, ' ').split(/\s+/).filter(Boolean);
  const found = new Map<string, string[]>();
  let current = '';
  for (const word of words) {
    if (KEYWORDS.test(word)) {
      current = word.replace(/S$/, '').replace(/^PROPERTIE$/, 'PROPERTY');
      if (!found.has(current)) found.set(current, []);
    } else if (current) {
      found.get(current)!.push(word);
    }
  }
  for (const [key, list] of found) found.set(key, key === 'CONSTANT' ? list : [...list].sort());
  return found;
}

function behavior(config: string): string {
  const all = sections(config);
  all.delete('CONSTANT');
  return JSON.stringify([...all].sort(([a], [b]) => a.localeCompare(b)));
}

it('#3914.0a3c9a66 TLC checks specs/SocketRoles.tla with SocketRoles.designed.cfg and finds 0 violations of NoUnhookedExec and AppRoleSeparated', () => {
  expect(existsSync(SPEC), `${SPEC} exists`).toBe(true);
  expect(existsSync(DESIGNED), `${DESIGNED} exists`).toBe(true);
  const text = readFileSync(SPEC, 'utf8');
  expect(text, `${MODEL}.tla is module ${MODEL}`).toMatch(new RegExp(`^-{4,}\\s*MODULE\\s+${MODEL}\\s*-{4,}`, 'm'));
  const listed = sections(readFileSync(DESIGNED, 'utf8')).get('INVARIANT') ?? [];
  for (const name of INVARIANTS) {
    expect(text, `${MODEL}.tla defines ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*(\\([^)]*\\))?\\s*==`, 'm'));
    expect(listed, `${MODEL}.designed.cfg checks ${name} as an invariant`).toContain(name);
  }
  const run = tlc(DESIGNED);
  expect(run.out, `TLC reports no violation:\n${run.out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
  expect(run.out, `TLC completes with no error found:\n${run.out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
  expect(run.status, `TLC exits 0:\n${run.out.slice(-3000)}`).toBe(0);
  const distinct = Number(/([\d,]+) distinct states found/.exec(run.out)?.[1]?.replace(/,/g, '') ?? 0);
  expect(distinct, `the designed model moves past its initial state:\n${run.out.slice(-3000)}`).toBeGreaterThan(1);
}, 150_000); // deadline: one TLC run bounded at 120 s

it('#3914.0a3c9a66 SocketRoles.run-start-outside.cfg violates NoUnhookedExec and SocketRoles.app-control-token.cfg violates AppRoleSeparated, each differing from SocketRoles.designed.cfg only in its constants', () => {
  expect(existsSync(SPEC), `${SPEC} exists`).toBe(true);
  expect(existsSync(DESIGNED), `${DESIGNED} exists`).toBe(true);
  const designed = readFileSync(DESIGNED, 'utf8');
  for (const [plant, invariant] of PLANTED) {
    const cfg = join(FOLDER, `${MODEL}.${plant}.cfg`);
    expect(existsSync(cfg), `${cfg} exists`).toBe(true);
    const config = readFileSync(cfg, 'utf8');
    expect(behavior(config), `${MODEL}.${plant}.cfg checks the same spec and invariants as ${MODEL}.designed.cfg, changing only constants`).toBe(behavior(designed));
    expect(JSON.stringify(sections(config).get('CONSTANT') ?? []), `${MODEL}.${plant}.cfg sets its constants differently from ${MODEL}.designed.cfg`).not.toBe(JSON.stringify(sections(designed).get('CONSTANT') ?? []));
    const run = tlc(cfg);
    expect(run.out, `TLC finds ${invariant} violated under ${MODEL}.${plant}.cfg:\n${run.out.slice(-3000)}`).toMatch(new RegExp(`Invariant ${invariant} is violated`));
  }
}, 270_000); // deadline: two TLC runs, each bounded at 120 s
