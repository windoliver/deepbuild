import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openEvidenceStore, type PutResult } from '../src/index.js';

const hash = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const label = { kind: 'file', source: 'fixture', redaction: 'complete' as const, license: { name: 'CC0-1.0', allows: [] } };
const reversing = { seal: async (b: Uint8Array) => Uint8Array.from(b).reverse(), unseal: async (b: Uint8Array) => Uint8Array.from(b).reverse() };
const shaOf = (put: PutResult): string => { if (put.status !== 'stored') throw Error(put.reason); return put.evidence.sha256; };

it('gives the path of a whole stored file whose bytes match its name, and refuses a sealed, a changed, a joined and an absent one', async () => {
  const root = await mkdtemp(join(tmpdir(), 'whole-file-'));
  try {
    const store = await openEvidenceStore({ root, sealer: reversing });
    const writer = store.connect({ role: 'deepbuild', via: 'job' });
    const plain = Buffer.from('a whole file');
    const path = await store.wholeFile(shaOf(await writer.put({ ...label, bytes: plain })));
    expect(path).toBe(join(root, hash(plain).slice(0, 2), hash(plain).slice(2)));
    expect(await readFile(path)).toEqual(plain);

    const sealed = shaOf(await writer.put({ ...label, bytes: Buffer.from('held out'), sealed: true }));
    await expect(store.wholeFile(sealed)).rejects.toThrow(`evidence ${sealed} is fixture, kept sealed: no read returns its bytes`);

    await writeFile(path, 'edited in place');
    await expect(store.wholeFile(hash(plain))).rejects.toThrow(`evidence ${hash(plain)} is corrupt: its bytes no longer match its hash`);

    const parts = [shaOf(await writer.put({ ...label, bytes: Buffer.from('one ') })), shaOf(await writer.put({ ...label, bytes: Buffer.from('two') }))];
    const joined = shaOf(await writer.put({ ...label, parts }));
    for (const sha of [joined, 'f'.repeat(64), 'not a hash']) await expect(store.wholeFile(sha)).rejects.toMatchObject({ code: 'missing', message: `the evidence store holds no whole file ${sha}` });
  } finally { await rm(root, { recursive: true, force: true }); }
});
