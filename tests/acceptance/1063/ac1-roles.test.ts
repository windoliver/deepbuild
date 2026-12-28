import { describe, expect, it } from 'vitest';
import {
  AC, PLANTED, TIMEOUT, claimRepo, configureMacOnly, logicBin, moduleOf, onReferenceMac, plantedCall, prebuild, provenance, runJob,
  sandbox, sha256, show, sourceOf,
} from './helpers.ts';

prebuild(() => { logicBin(); moduleOf(false); moduleOf(true); });

describe(`${AC} a library, a logic bot, a provider and a migration built from a line the commit lacks fail logic.provenance`, () => {
  it.each(PLANTED.map((p) => [p.role, p] as const))(
    `${AC} a planted %s module built with one line added to rules.rs fails logic.provenance as a hash mismatch, naming the item, its role and both hashes, never PASS`,
    (role, p) => {
      onReferenceMac();
      const clean = moduleOf(false);
      const planted = moduleOf(true);
      const rebuilt = sha256(clean);
      const named = sha256(planted);
      expect(named, 'the planted line changes the module').not.toBe(rebuilt);
      const box = sandbox();
      configureMacOnly(box);
      const claim = claimRepo(box);
      runJob(box, claim, p.item, role, sourceOf());
      const verdict = provenance(box, plantedCall(p, clean, planted, claim));
      expect(verdict.verdict, `logic.provenance fails the planted ${role}: ${show(verdict.raw)}`).toBe('FAIL');
      const mismatch = verdict.failures.find((f) => f['rule'] === 'hash_mismatch' && f['role'] === role);
      expect(mismatch, `a hash_mismatch failure for the ${role}: ${show(verdict.failures as never)}`).toBeDefined();
      expect(mismatch, `it names the item, the role ${role}, the document's hash and the rebuilt hash`).toMatchObject({ item: p.item, role, named, rebuilt });
    },
    TIMEOUT,
  );
});
