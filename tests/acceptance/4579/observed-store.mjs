import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEvidenceStore as openKept, scrubText } from '../../../packages/evidence/dist/index.js';

export * from '../../../packages/evidence/dist/index.js';

const EIGHT_MB = 8_000_000;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sizeOf = (path) => statSync(path, { throwIfNoEntry: false })?.size ?? 0;

function filesOfEightMBUnderTmpdir() {
  return readdirSync(tmpdir(), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => sizeOf(path) >= EIGHT_MB)
    .map((path) => ({ size: sizeOf(path), sha256: sha256(readFileSync(path)) }));
}

export async function openEvidenceStore(options) {
  const report = { inputsAtOpen: filesOfEightMBUnderTmpdir(), sinks: [] };
  const save = () => writeFileSync(process.env.ACCEPTANCE_4579_REPORT, JSON.stringify(report));
  save();
  const store = await openKept(options);
  return {
    ...store,
    connect(peer) {
      const writer = store.connect(peer);
      return {
        ...writer,
        text(request) {
          const sink = writer.text(request);
          const written = [];
          const seen = { run: request.run ?? null, writes: [] };
          report.sinks.push(seen);
          return {
            async write(chunk) {
              const bytes = Buffer.from(chunk);
              written.push(bytes);
              seen.writes.push(bytes.length);
              return sink.write(chunk);
            },
            async close() {
              const result = await sink.close();
              const input = Buffer.concat(written);
              seen.writtenSha256 = sha256(input);
              seen.expectedSha256 = sha256(Buffer.from(scrubText(input.toString('utf8'), request.run)));
              seen.status = result.status;
              if (result.status === 'stored') {
                seen.evidenceSha256 = result.evidence.sha256;
                seen.storedSha256 = sha256(Buffer.from(await store.read(result.evidence.sha256)));
              }
              save();
              return result;
            },
          };
        },
      };
    },
  };
}
