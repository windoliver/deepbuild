import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import type { Evidence, EvidenceStore, PutResult } from '@deepbuild/evidence';
import type { JobDeps } from './jobs.js';

type StoreDeps = Pick<JobDeps, 'keep' | 'licenseOf' | 'has' | 'read' | 'adopt' | 'files'>;
const UNKNOWN = { kind: 'file', source: 'unrecorded', redaction: 'unknown', license: { name: 'unknown', allows: [] } } as const;

export function jobStore(store: EvidenceStore, stored: (put: PutResult, what: string) => Promise<Evidence>): StoreDeps {
  const job = () => store.connect({ role: 'deepbuild', via: 'job' });
  const agent = () => store.connect({ role: 'agent', session: 'unknown' });
  const whole = async (sha256: string) => ({ file: await store.wholeFile(sha256), sha256 });
  const named = async (sha256: string, path: string) => ({ file: (await whole(sha256)).file, sha256: createHash('sha256').update(path).digest('hex') });
  return {
    keep: async (bytes, source, license = { name: 'job output', allows: [] }) => (await stored(await job().put({ bytes, kind: 'file', source, redaction: 'complete', license }), `a job output from ${source}`)).sha256,
    licenseOf: async (sha) => (await store.get(sha))?.license,
    has: async (sha) => (await store.get(sha)) !== undefined,
    read: (sha) => store.read(sha),
    adopt: async (bytes) => { await stored(await agent().put({ bytes, ...UNKNOWN }), 'a file of unknown origin'); },
    files: {
      keep: async (file, source, license = { name: 'job output', allows: [] }, sha256) => (await stored(await job().file({ file, ...(sha256 !== undefined && { sha256 }), kind: 'file', source, redaction: 'complete', license }), `a job output from ${source}`)).sha256,
      stored: whole,
      given: async (path) => {
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
        const sha256 = hash.digest('hex');
        try {
          return await named(sha256, path);
        } catch (e) {
          if ((e as { code?: unknown }).code !== 'missing') throw e;
        }
        await stored(await agent().file({ file: path, sha256, ...UNKNOWN }), 'a file of unknown origin');
        return named(sha256, path);
      },
    },
  };
}
