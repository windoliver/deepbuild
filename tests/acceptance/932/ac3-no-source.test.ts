import { describe, expect, it } from 'vitest';
import {
  AC, ITEM, ROLE, TIMEOUT, TOOLCHAIN, claimRepo, configureHosts, logicBin, moduleOf, onReferenceMac, pieceOf, prebuild, provenance, sandbox, sha256,
  show, sourceOf, type Provenance,
} from './helpers.ts';

prebuild(() => { logicBin(); moduleOf(false); });

function sourcelessProblems(v: Provenance): string[] {
  const problems: string[] = [];
  if (v.verdict !== 'BLOCKED') problems.push(`logic.provenance on ${ITEM}, a program with no source, is ${v.verdict}, not BLOCKED`);
  if (typeof v.ask !== 'string' || !v.ask.includes(ITEM)) problems.push(`logic.provenance's one unblock ask doesn't name ${ITEM}: ${show(v.ask)}`);
  return problems;
}

function sourcelessVerdict(planted?: 'provenance_passes_sourceless'): Provenance {
  const box = sandbox();
  configureHosts(box, ['macos-arm64', 'linux-x86_64']);
  const claim = claimRepo(box);
  return provenance(box, pieceOf(moduleOf(false), null), claim, planted ? { planted } : {});
}

describe(`${AC[3]} a program with no source, or a receipt the claim carries, never passes`, () => {
  it(`${AC[3]} a program with no source leaves logic.provenance BLOCKED with one unblock ask naming the item, never PASS`, () => {
    onReferenceMac();
    expect(sourcelessProblems(sourcelessVerdict()), 'BLOCKED with one ask naming the item').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} a planted check that passes a program without a source (provenance_passes_sourceless) fails, naming the item`, () => {
    onReferenceMac();
    const problems = sourcelessProblems(sourcelessVerdict('provenance_passes_sourceless'));
    expect(problems.length, 'the criterion fails on the planted check').toBeGreaterThan(0);
    expect(problems.join('\n'), 'the failure names the item').toContain(ITEM);
  }, TIMEOUT);

  it(`${AC[3]} a receipt carried in the claim, not written by the runner job, is refused, naming it, and never passes`, () => {
    onReferenceMac();
    const program = moduleOf(false);
    const box = sandbox();
    configureHosts(box, ['macos-arm64', 'linux-x86_64']);
    const claim = claimRepo(box);
    const carried = ['macos', 'linux'].map((os, i) => ({
      item: ITEM, role: ROLE, commit: claim.commit, paths: [], toolchain: TOOLCHAIN, lockfile: { path: 'Cargo.lock', hash: '0'.repeat(64) },
      target: 'wasm32-unknown-unknown', build_key: sha256(`carried-${i}`), module: sha256(program), host: { os, arch: os === 'macos' ? 'aarch64' : 'x86_64' },
    }));
    const v = provenance(box, pieceOf(program, sourceOf()), claim, { receipts: carried });
    expect(v.verdict, `a carried receipt never passes: ${show(v.raw)}`).not.toBe('PASS');
    for (const r of carried) {
      expect(v.refusals.find((x) => x['rule'] === 'carried_receipt' && x['build_key'] === r.build_key), `the carried receipt ${r.build_key} is refused, naming it: ${show(v.refusals as never)}`).toBeDefined();
    }
  }, TIMEOUT);
});
