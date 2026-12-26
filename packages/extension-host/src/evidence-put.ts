import type { EvidenceStore } from '@deepbuild/evidence';
import { ulid, type Connection, type RecordStore } from '@deepbuild/record';
import { CORE } from './host-shared.js';

export interface Keeping { evidence?: EvidenceStore | undefined; record: RecordStore; now: () => number }

export async function putEvidence(host: Keeping & { evidence: EvidenceStore }, connection: Connection, file: { bytes: Uint8Array; kind: string; named: string }): Promise<string> {
  const put = await host.evidence.connect({ role: 'agent', session: connection.session ?? 'unknown' })
    .put({ bytes: file.bytes, kind: file.kind, source: `${connection.writer}:${file.named}`, redaction: 'unknown', license: { name: 'unknown', allows: [] } });
  if (put.status !== 'stored') throw Error(`the evidence store refused ${file.named}: ${put.reason}`);
  const ev = put.evidence;
  const now = host.now();
  await host.record.append(CORE, {
    v: 1, id: ulid(now), kind: 'evidence.stored', ts: now,
    data: { sha256: ev.sha256, kind: ev.kind, type: ev.type, size: ev.size, origin: ev.origin, redaction: ev.redaction, license: ev.license.name, derived_from: [...ev.derivedFrom], step_times: [] },
  });
  return ev.sha256;
}
