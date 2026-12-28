import { describe, expect, it } from 'vitest';
import {
  AC, MAC, MOVED_TOOLCHAIN, TIMEOUT, TOOLCHAIN, claimRepo, configureHosts, lineFor, logicBin, moduleOf, onReferenceMac, pieceOf, prebuild,
  provenance, runJob, sandbox, show, sourceOf, type JobLine, type JobPlanted,
} from './helpers.ts';

prebuild(() => { logicBin(); moduleOf(false); });

function movedProblems(before: JobLine, after: JobLine): string[] {
  const problems: string[] = [];
  if (after.build_key === before.build_key) problems.push(`the build key ${after.build_key} is unchanged after the field toolchain moved from ${TOOLCHAIN} to ${MOVED_TOOLCHAIN}`);
  if (after.state === 'reused') problems.push(`the job reused the receipt under the old key, whose toolchain is ${show(before.receipt?.['toolchain'])}, for toolchain ${MOVED_TOOLCHAIN}`);
  if (after.state === 'built' && after.receipt?.['toolchain'] !== MOVED_TOOLCHAIN) problems.push(`the rebuilt receipt's toolchain is ${show(after.receipt?.['toolchain'])}, not ${MOVED_TOOLCHAIN}`);
  if (after.state === 'blocked' && !String(after.ask).includes(MOVED_TOOLCHAIN)) problems.push(`the job is blocked with an ask that doesn't name the toolchain ${MOVED_TOOLCHAIN}: ${show(after.ask)}`);
  if (!['built', 'blocked', 'reused'].includes(after.state)) problems.push(`the job's state after the toolchain moved is ${after.state}`);
  return problems;
}

function moveToolchain(planted?: JobPlanted): { before: JobLine; after: JobLine; refusals: ReturnType<typeof provenance>['refusals']; verdict: string } {
  const box = sandbox();
  configureHosts(box, ['macos-arm64']);
  const claim = claimRepo(box);
  const before = lineFor(runJob(box, claim, sourceOf(), planted ? { planted } : {}), MAC);
  expect(before.state, `the job built under ${TOOLCHAIN}: ${show(before.ask)}`).toBe('built');
  const v = provenance(box, pieceOf(moduleOf(false), sourceOf(MOVED_TOOLCHAIN)), claim);
  const after = lineFor(runJob(box, claim, sourceOf(MOVED_TOOLCHAIN), planted ? { planted } : {}), MAC);
  return { before, after, refusals: v.refusals, verdict: v.verdict };
}

describe(`${AC[5]} moving the toolchain pin changes the build key`, () => {
  it(`${AC[5]} moving the pin from rust@1.99.1 to rust@1.99.0 changes the build key, the receipt under the old key is refused naming the key, and the job runs again`, () => {
    onReferenceMac();
    const { before, after, refusals, verdict } = moveToolchain();
    expect(verdict, 'the old receipt never passes the moved pin').not.toBe('PASS');
    expect(refusals.find((r) => r['rule'] === 'old_key' && r['build_key'] === before.build_key), `logic.provenance refuses the receipt under the old key, naming it: ${show(refusals as never)}`).toBeDefined();
    expect(movedProblems(before, after), 'the job runs again under the new key').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} a planted key that leaves out the toolchain (key_drops_toolchain) reuses the old receipt and fails, naming the field`, () => {
    onReferenceMac();
    const { before, after } = moveToolchain('key_drops_toolchain');
    const problems = movedProblems(before, after);
    expect(after.state, 'the planted key reuses the old receipt').toBe('reused');
    expect(problems.length, 'the criterion fails on the planted key').toBeGreaterThan(0);
    expect(problems.join('\n'), 'the failure names the field').toContain('toolchain');
  }, TIMEOUT);
});
