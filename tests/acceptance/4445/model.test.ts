import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { AC } from './criteria.ts';

const FOLDER = fileURLToPath(new URL('../../../formal/tla/', import.meta.url));
const MODEL = 'AgentToolDiscoverability';
const INVARIANTS = ['CanMintNewDocWithoutPreMint', 'AcceptsNativeJsonObjects'];

const PLANTED = String.raw`---- MODULE AgentToolDiscoverability ----
EXTENDS Naturals
VARIABLES sent, minted, objects
vars == <<sent, minted, objects>>
Init == sent = "none" /\ minted = TRUE /\ objects = TRUE
SendObjectDocument == sent = "none" /\ sent' = "object" /\ objects' = FALSE /\ UNCHANGED minted
Idle == UNCHANGED vars
Next == SendObjectDocument \/ Idle
Spec == Init /\ [][Next]_vars
CanMintNewDocWithoutPreMint == minted
AcceptsNativeJsonObjects == objects
====
`;

function toolchain(): { java: string; jar: string } {
  const java = process.env.JAVA ?? 'java';
  const jar = process.env.TLA2TOOLS ?? '';
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java} (set JAVA to one): ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  return { java, jar };
}

function tlc(folder: string): string {
  const { java, jar } = toolchain();
  const meta = mkdtempSync(join(tmpdir(), 'ac4445-tlc-'));
  try {
    const run = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', `${MODEL}.cfg`, '-metadir', meta, '-noGenerateSpecTE', '-workers', '1', '-cleanup', `${MODEL}.tla`], { cwd: folder, encoding: 'utf8', timeout: 100_000 });
    return `exit ${run.status}\n${run.stdout ?? ''}${run.stderr ?? ''}`;
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}

it(`${AC.model} TLC checks formal/tla/${MODEL}.tla with its .cfg and finds 0 violations of ${INVARIANTS.join(', ')}`, () => {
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
  const out = tlc(FOLDER);
  expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
  expect(out, `TLC completes with no error found:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
  expect(out, `TLC exits 0:\n${out.slice(-3000)}`).toMatch(/^exit 0\n/);
}, 120_000);

it(`${AC.model} planted model whose deep_show refuses a native object document fails TLC on AcceptsNativeJsonObjects`, () => {
  const folder = mkdtempSync(join(tmpdir(), 'ac4445-planted-'));
  try {
    writeFileSync(join(folder, `${MODEL}.tla`), PLANTED);
    writeFileSync(join(folder, `${MODEL}.cfg`), `SPECIFICATION Spec\nINVARIANTS\n${INVARIANTS.join('\n')}\n`);
    const out = tlc(folder);
    expect(out, `TLC reports AcceptsNativeJsonObjects violated:\n${out.slice(-3000)}`).toMatch(/Invariant AcceptsNativeJsonObjects is violated/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}, 120_000);
