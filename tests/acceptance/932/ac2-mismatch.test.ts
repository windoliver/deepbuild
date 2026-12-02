import { describe, expect, it } from 'vitest';
import {
  AC, ITEM, TIMEOUT, claimRepo, configureHosts, logicBin, moduleOf, onReferenceMac, pieceOf, prebuild, provenance, runJob, sandbox,
  sha256, show, sourceOf,
} from './helpers.ts';

prebuild(() => { logicBin(); moduleOf(false); moduleOf(true); });

describe(`${AC[2]} a module built from a line the commit lacks fails logic.provenance`, () => {
  it(`${AC[2]} a planted module built with one line added to rules.rs fails logic.provenance as a hash mismatch, naming the item and both hashes, never PASS`, () => {
    onReferenceMac();
    const clean = sha256(moduleOf(false));
    const planted = moduleOf(true);
    const named = sha256(planted);
    expect(named, 'the planted line changes the module').not.toBe(clean);
    const box = sandbox();
    configureHosts(box, ['macos-arm64']);
    const claim = claimRepo(box);
    runJob(box, claim, sourceOf());
    const verdict = provenance(box, pieceOf(planted, sourceOf()), claim);
    expect(verdict.verdict, `logic.provenance fails the planted module: ${show(verdict.raw)}`).toBe('FAIL');
    const mismatch = verdict.failures.find((f) => f['rule'] === 'hash_mismatch');
    expect(mismatch, `a hash_mismatch failure: ${show(verdict.failures as never)}`).toBeDefined();
    expect(mismatch, 'it names the item, the document\'s hash and the rebuilt hash').toMatchObject({ item: ITEM, named, rebuilt: clean });
  }, TIMEOUT);
});
