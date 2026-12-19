import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { d1Digest, type Schema } from '../../../packages/contracts/src/index.ts';
import { REPO, TIMEOUT, show, useCleanup, type JsonObject } from '../549/helpers.ts';
import { runAsync } from '../309/helpers.ts';
import { AC, lastLineOf } from './helpers.ts';

useCleanup();

const DIGESTS = {
  'relay@1': 'd1:f7e59eca7fb05b1b6b9478950eab15d8742280914750d66e98932e9e64c0d3c7',
  'relay@2': 'd1:5e69911ed60b4730d2b63a7aa98c8107f920eb5a01fce09dc0880cd243c8b32a',
} as const;

describe(`${AC[7]} the relay protocol is what it was`, () => {
  it(`${AC[7]} relay@1's and relay@2's digests in packages/contracts/digests.json are the base's, and each contract file still has its own`, () => {
    const committed = readFileSync(join(REPO, 'packages/contracts/digests.json'), 'utf8');
    for (const [name, digest] of Object.entries(DIGESTS)) {
      expect(committed, `packages/contracts/digests.json gives ${name} the base's digest`).toContain(`"${name}": "${digest}"`);
      const contract = JSON.parse(readFileSync(join(REPO, 'packages/contracts/slots', `${name}.json`), 'utf8')) as Schema;
      expect(d1Digest(contract), `packages/contracts/slots/${name}.json has the base's digest`).toBe(digest);
    }
  });

  it(`${AC[7]} the relay suite (scripts/relay-kit.mjs) passes on the relay`, async () => {
    const r = await runAsync([process.execPath, 'scripts/relay-kit.mjs'], { timeoutMs: TIMEOUT });
    const report = lastLineOf(r.stdout, `node scripts/relay-kit.mjs (exit ${String(r.status)}; stderr: ${r.stderr.slice(-600)})`)['relay_kit'] as JsonObject | undefined;
    expect({ exit: r.status, status: report?.['status'], suite: report?.['suite'] }, `node scripts/relay-kit.mjs: ${r.stdout.slice(-2000)} ${show(report)}`).toEqual({ exit: 0, status: 'PASS', suite: 'PASS' });
  }, TIMEOUT);
});
