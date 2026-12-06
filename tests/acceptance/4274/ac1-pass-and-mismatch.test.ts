import { describe, expect, it } from 'vitest';
import {
  AC, ITEM, LINUX, MAC, TIMEOUT, claimRepo, configureHosts, deepRun, moduleOf, needLinuxHost, onReferenceMac, rebuild, rebuiltOn,
  reportOf, sandbox, sha256, show, sourceOf, useBuilds, type Box, type Claim,
} from './helpers.ts';

useBuilds(['deep-show'], () => { moduleOf(false); moduleOf(true); });

let rebuilt: { box: Box; claim: Claim } | undefined;
function rebuiltOnBothHosts(): { box: Box; claim: Claim } {
  onReferenceMac();
  needLinuxHost();
  moduleOf(false);
  if (rebuilt) return rebuilt;
  const box = sandbox();
  configureHosts(box, ['macos-arm64', 'linux-x86_64']);
  const claim = claimRepo(box);
  const lines = rebuild(box, claim);
  for (const host of [MAC, LINUX]) rebuiltOn(lines, host);
  rebuilt = { box, claim };
  return rebuilt;
}

describe(`${AC[1]} a logic.provenance requirement in deep_run judges #932's fixture against the claim's commit`, () => {
  it(`${AC[1]} a claim with a logic.provenance requirement on #932's fixture, rebuilt on macOS arm64 and Linux x86_64, gets PASS in deep_run`, () => {
    const { box, claim } = rebuiltOnBothHosts();
    const row = deepRun(box, moduleOf(false), sourceOf(), claim);
    expect(row.result, `the requirement's row passes: ${show(row.raw)}`).toBe('PASS');
    const report = reportOf(row);
    expect(report.verdict, 'the row carries logic.provenance\'s PASS').toBe('PASS');
    expect(report.failures, 'no failure').toEqual([]);
    expect(report.refusals, 'no refusal').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} the planted rules.rs module, its added line missing from the claim's commit, FAILs in deep_run with hash_mismatch naming both hashes`, () => {
    const { box, claim } = rebuiltOnBothHosts();
    const named = sha256(moduleOf(true));
    const clean = sha256(moduleOf(false));
    expect(named, 'the planted line changes the module').not.toBe(clean);
    const row = deepRun(box, moduleOf(true), sourceOf(), claim);
    expect(row.result, `the requirement's row fails: ${show(row.raw)}`).toBe('FAIL');
    const report = reportOf(row);
    expect(report.verdict, 'the row carries logic.provenance\'s FAIL').toBe('FAIL');
    expect(report.failures, `hash_mismatch on ${ITEM}, naming the document's hash and the rebuilt one`)
      .toContainEqual(expect.objectContaining({ rule: 'hash_mismatch', item: ITEM, named, rebuilt: clean }));
  }, TIMEOUT);
});
