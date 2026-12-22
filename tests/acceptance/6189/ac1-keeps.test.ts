import { describe, expect, it } from 'vitest';
import { kindWorld, shown } from '../1922/helpers.ts';
import { CHANGES, judgeKeeps, keepersOf, proof } from './helpers.ts';

describe('#6189.3ad0ff31 A hub qualified a package, and then one file in a shared `run.dir` changed. Installing the package again succeeds, and each tool in that folder whose run reads no changed file keeps its name@version and qualifies. A test fails on a host whose build hashes the whole `run.dir`', () => {
  for (const change of CHANGES) {
    it(`with ${change.file} changed, which only ${change.reader} ${change.how}, the package installs again and ${keepersOf(change).join(' and ')} keep their name@version and build and run`, async () => {
      const w = await kindWorld();
      const { again, failures, seen } = await judgeKeeps(w, change);
      proof(`ac1-${change.reader}.json`, { failures, seen });
      expect(again.code, `installing the package again succeeds: ${shown(again)}`).toBe(0);
      expect(failures).toEqual([]);
    }, 900_000);
  }
});
