import { createHash } from 'node:crypto';
import type { Connection } from '@deepbuild/record';
import { putEvidence, type Keeping } from './evidence-put.js';

interface Drawn { png: Buffer; machine: unknown; unasked: number }
export type DrawnFrames = Map<string, Drawn>;

export function withoutPictures(drawn: DrawnFrames, reply: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(reply.seen)) return reply;
  const seen = (reply.seen as { png: string; machine: unknown }[]).map(({ png, ...frame }) => {
    const bytes = Buffer.from(png, 'base64');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    drawn.set(sha256, { png: bytes, machine: frame.machine, unasked: (drawn.get(sha256)?.unasked ?? 0) + 1 });
    return frame;
  });
  return { ...reply, seen };
}

export async function shownFrame(drawn: DrawnFrames | undefined, sha256: unknown, host: Keeping, connection: Connection): Promise<Buffer> {
  const frame = drawn?.get(String(sha256));
  if (!drawn || !frame) throw Error(`deep.source.ask: no play of the running check drew the frame ${String(sha256)}`);
  if (--frame.unasked === 0) drawn.delete(String(sha256));
  if (host.evidence) await putEvidence({ ...host, evidence: host.evidence }, connection, { bytes: frame.png, kind: 'frame', named: `frame drawn by ${JSON.stringify(frame.machine)}` });
  return frame.png;
}
