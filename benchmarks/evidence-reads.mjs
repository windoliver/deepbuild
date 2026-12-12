import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openEvidenceStore } from '@deepbuild/evidence';

const [root, operation, sha] = process.argv.slice(2);
if (root) {
  const store = await openEvidenceStore({ root, readOnly: true });
  const start = performance.now();
  const bytes = operation === 'baseline' ? await store.admitBaseline(sha) : await store.read(sha);
  const ms = performance.now() - start;
  const digest = bytes && createHash('sha256').update(bytes).digest('hex');
  console.log(JSON.stringify({ operation, bytes: bytes?.length, digest, ms, peakMiB: process.resourceUsage().maxRSS / 1024 }));
} else {
  const dir = mkdtempSync(join(tmpdir(), 'deep-evidence-reads-'));
  try {
    const writer = (await openEvidenceStore({ root: dir })).connect({ role: 'deepbuild', via: 'capture' });
    const put = async (data) => {
      const result = await writer.put({ kind: 'transcript-copy', source: 'bench', license: { name: 'CC0-1.0', allows: [] }, redaction: 'complete', ...data });
      if (result.status !== 'stored') throw Error(result.reason);
      return result.evidence.sha256;
    };
    const mib = 1024 * 1024;
    const plain = await put({ kind: 'asset.pack', bytes: Buffer.alloc(96 * mib, 97) });
    const packed = await put({ bytes: Buffer.alloc(96 * mib, 98) });
    const leaf = await put({ bytes: Buffer.alloc(mib, 99) });
    const joined = await put({ parts: Array(96).fill(leaf) });
    for (const [name, hash] of Object.entries({ plain, packed, joined, baseline: plain })) {
      execFileSync(process.execPath, [fileURLToPath(import.meta.url), dir, name, hash], { stdio: 'inherit', timeout: 120_000 });
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
