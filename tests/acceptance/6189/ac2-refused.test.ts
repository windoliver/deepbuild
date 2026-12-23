import { describe, expect, it } from 'vitest';
import { kindWorld } from '../1922/helpers.ts';
import { CHANGES, judgeRefused, proof } from './helpers.ts';

describe('#6189.47ffc735 A tool whose run reads a changed file, whether it imports it or reads it as data, is still refused under its old name@version. A test fails on a host that hashes only the entry (the `job-build-entry-only` plant) and on one that stops comparing builds', () => {
  for (const change of CHANGES) {
    it(`with ${change.file} changed, ${change.reader}, whose run ${change.how} it, is refused under its old name@version, and the host planted as job-build-entry-only accepts it and fails, naming the file`, async () => {
      const right = await judgeRefused(await kindWorld(), change);
      proof(`ac2-${change.reader}.json`, { failures: right.failures, seen: right.seen });
      const planted = await judgeRefused(await kindWorld('job-build-entry-only'), change);
      proof(`ac2-${change.reader}-planted-job-build-entry-only.json`, { failures: planted.failures, seen: planted.seen });
      expect(right.again.code, `the install with ${change.file} changed and every version kept is refused`).not.toBe(0);
      expect(right.failures).toEqual([]);
      expect(planted.failures.filter((f) => f.includes('was accepted') && f.includes(change.file)), `the judge fails the planted host, naming ${change.file}: ${JSON.stringify(planted.failures)}`).toHaveLength(1);
    }, 900_000);
  }
});
