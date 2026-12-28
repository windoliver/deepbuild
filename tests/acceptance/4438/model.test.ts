import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ID } from './helpers.ts';

const FOLDER = fileURLToPath(new URL('../../../formal/tla-ux/', import.meta.url));
const MODEL = 'AnswerAndUndoFlow';
const INVARIANTS = ['CardAlwaysArmsOnCompactWindow', 'NoFocusTugOfWar', 'UndoWiredAndFlowAdvances'] as const;
const WRONG: Record<string, (typeof INVARIANTS)[number]> = {
  'fixed-card-height': 'CardAlwaysArmsOnCompactWindow',
  'card-reclaims-focus': 'NoFocusTugOfWar',
  'receipt-stalls': 'UndoWiredAndFlowAdvances',
  'undo-card-only': 'UndoWiredAndFlowAdvances',
};

function modelFiles(cfgName: string): { spec: string; cfg: string } {
  const spec = join(FOLDER, `${MODEL}.tla`);
  const cfg = join(FOLDER, cfgName);
  expect(existsSync(spec), `formal/tla-ux/${MODEL}.tla exists`).toBe(true);
  expect(existsSync(cfg), `formal/tla-ux/${cfgName} exists`).toBe(true);
  const text = readFileSync(spec, 'utf8');
  for (const name of INVARIANTS) expect(text, `${MODEL}.tla defines ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*(\\([^)]*\\))?\\s*==`, 'm'));
  expect(text, `${MODEL}.tla has an Init and a Next`).toMatch(/^\s*Init\s*==[\s\S]*^\s*Next\s*==/m);
  return { spec, cfg };
}

function tlc(spec: string, cfg: string): { out: string; status: number | null } {
  const java = process.env.JAVA ?? '';
  const jar = process.env.TLA2TOOLS ?? '';
  if (!java) throw Error('BLOCKED: JAVA is unset: set it to a Java 11+ runtime');
  const runs = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (runs.status !== 0) throw Error(`BLOCKED: no Java runtime runs as ${java}: ${(runs.stderr ?? String(runs.error)).trim().slice(0, 300)}`);
  if (!jar || !existsSync(jar)) throw Error(`BLOCKED: no tla2tools.jar at ${jar || '(TLA2TOOLS unset)'}: set TLA2TOOLS to its path`);
  const meta = mkdtempSync(join(tmpdir(), 'ac4438-tlc-'));
  try {
    const r = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-config', cfg, '-metadir', meta, '-workers', '1', '-cleanup', spec], { cwd: FOLDER, encoding: 'utf8', timeout: 300_000 });
    return { out: `${r.stdout ?? ''}${r.stderr ?? ''}`, status: r.status };
  } finally {
    rmSync(meta, { recursive: true, force: true });
  }
}

describe(`AC1 ${ID.model} AnswerAndUndoFlow.tla passes with 0 violations of CardAlwaysArmsOnCompactWindow, NoFocusTugOfWar and UndoWiredAndFlowAdvances`, () => {
  it(`AC1 TLC checks formal/tla-ux/${MODEL}.tla with ${MODEL}.cfg and finds no violation of any of the three invariants`, () => {
    const { spec, cfg } = modelFiles(`${MODEL}.cfg`);
    const config = readFileSync(cfg, 'utf8');
    for (const name of INVARIANTS) expect(config, `${MODEL}.cfg checks ${name}`).toMatch(new RegExp(`^\\s*INVARIANTS?\\b[\\s\\S]*\\b${name}\\b`, 'm'));
    const { out, status } = tlc(spec, cfg);
    expect(out, `TLC reports no violation:\n${out.slice(-3000)}`).not.toMatch(/is violated|Error:|TLC threw/);
    expect(out, `TLC completes with no error found:\n${out.slice(-3000)}`).toMatch(/Model checking completed\. No error has been found\./);
    expect(status, `TLC exits 0:\n${out.slice(-3000)}`).toBe(0);
  }, 330_000);

  it('AC1 wrong programs: TLC finds each planted .cfg violating the invariant it names', () => {
    for (const [wrong, invariant] of Object.entries(WRONG)) {
      const { spec, cfg } = modelFiles(`${MODEL}.${wrong}.cfg`);
      expect(readFileSync(cfg, 'utf8'), `${MODEL}.${wrong}.cfg checks ${invariant}`).toMatch(new RegExp(`\\b${invariant}\\b`));
      const { out } = tlc(spec, cfg);
      expect(out, `TLC on ${MODEL}.${wrong}.cfg reports ${invariant} violated:\n${out.slice(-3000)}`).toMatch(new RegExp(`Invariant ${invariant} is violated`));
    }
  }, 1_320_000);
});
