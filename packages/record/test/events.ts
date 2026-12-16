import { fixtures, type JsonValue } from '@deepbuild/contracts';
import { ulid, type Connection, type EventInput } from '../src/index.js';

export const T0 = 1_760_013_451_000;
let counter = 0n;
export const ulidAt = (ms: number): string => ulid(ms, (counter++).toString(16).padStart(20, '0'));
export const core = (session: string): Connection => ({ writer: 'core', actor: 'you', scope: 'you', session });
export const seqAt = (ms: number): string => `${BigInt(ms) * 1_000_000n}`;
export const hook = (session: string): Connection => ({ writer: 'hook', actor: 'you', scope: 'you', session });
export const data = (kind: string, index = 0): JsonValue => (fixtures(`${kind}@1`)[index] as { data: JsonValue }).data;
export const event = (kind: string, at: number, seq: string | undefined, patch: Record<string, JsonValue> = {}, index = 0): EventInput => ({
  v: 1, id: ulidAt(at), kind, ts: at, ...(seq === undefined ? {} : { seq }), data: { ...(data(kind, index) as Record<string, JsonValue>), ...patch },
});
