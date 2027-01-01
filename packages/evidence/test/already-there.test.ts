import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openEvidenceStore } from '../src/index.js';

const BYTES = Buffer.from('a document the canvas core wrote');

async function putOverAFileHolding(found: Uint8Array): Promise<{ before: bigint; after: bigint; held: Buffer }> {
  const root = mkdtempSync(join(tmpdir(), 'already-there-'));
  try {
    const sha = createHash('sha256').update(BYTES).digest('hex');
    const file = join(root, sha.slice(0, 2), sha.slice(2));
    mkdirSync(join(root, sha.slice(0, 2)));
    writeFileSync(file, found);
    const before = statSync(file, { bigint: true }).ino;
    const store = await openEvidenceStore({ root });
    const put = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: BYTES, kind: 'file', source: 'test', redaction: 'complete', license: { name: 'session', allows: [] }, inPlace: true });
    expect(put.status).toBe('stored');
    return { before, after: statSync(file, { bigint: true }).ino, held: readFileSync(file) };
  } finally { rmSync(root, { recursive: true, force: true }); }
}

it('a file said to be in place, and whole, is taken as it is, not written again', async () => {
  const { before, after } = await putOverAFileHolding(BYTES);
  expect(after).toBe(before);
});

it('a file said to be in place, which a crash left torn, is replaced by the whole one', async () => {
  const { held } = await putOverAFileHolding(BYTES.subarray(0, 5));
  expect(held).toEqual(BYTES);
});
