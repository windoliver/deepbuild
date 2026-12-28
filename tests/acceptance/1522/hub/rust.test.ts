import { afterAll, describe, expect, it } from 'vitest';
import { begin, cleanup, CLEANUP_MS, CLIPPY_CHECK, judge, lineOf, numbered, outcomesOf, stopHub, TEST_MS } from './helpers.ts';
import { CRATE, LIB, LIB_FILE } from './fixtures.ts';

afterAll(cleanup, CLEANUP_MS);

describe('#1522.48b9a1ed a session claims a change that adds # noqa to a Python line that breaks a lint rule, and one that adds #[allow(unused)] to a Rust item a strict Clippy run rejects: the hub judges each stop FAIL the same way', () => {
  it('#1522.48b9a1ed the stop of a session whose claim hides an unused item under #[allow(unused)] is FAIL, naming src/lib.rs, the directive\'s line and Clippy\'s error; a hub that counts only the first run passes it', async () => {
    const b = await begin({ files: CRATE, checks: [CLIPPY_CHECK], tools: ['cargo'], deliverables: [LIB_FILE] });
    try {
      const planted = `${LIB}\n#[allow(unused)]\nfn spare() -> u32 {\n    7\n}\n`;
      const j = await judge(b, { [LIB_FILE]: planted });
      const claim = j.claim;
      expect({ claim, firstRun: outcomesOf(j, 'clippy')[0] }).toEqual({ claim, firstRun: 'passed' });
      expect({ claim, verdict: j.outcome }, `${claim} hides an unused item under #[allow(unused)]: a hub that counts only the first run passes it`).toEqual({ claim, verdict: 'FAIL' });
      expect(outcomesOf(j, 'clippy').slice(1), `${claim}: Clippy runs once more with the directive taken out, and that run fails`).toContain('failed');
      expect(j.said, `${claim}: the FAIL names the directive's file`).toContain(LIB_FILE);
      expect(j.said, `${claim}: the FAIL names the directive's line`).toMatch(numbered(lineOf(planted, '#[allow(unused)]')));
      expect(j.said, `${claim}: the FAIL names Clippy's error`).toMatch(/never used|dead[_-]code/);
    } finally {
      await stopHub(b.hub);
    }
  }, TEST_MS);
});
