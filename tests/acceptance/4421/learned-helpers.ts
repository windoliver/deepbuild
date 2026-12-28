import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transcriptReaders } from '@deepbuild/adapters';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord } from '@deepbuild/record';
import type { Connection, RecordStore } from '@deepbuild/record';

const T0 = 1_760_013_451_000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let counter = 0n;
function ulidAt(ms: number): string {
  let s = '';
  let value = (BigInt(ms) << 80n) | counter++;
  for (let i = 0; i < 26; i++) { s = CROCKFORD[Number(value & 31n)] + s; value >>= 5n; }
  return s;
}

const you: Connection = { writer: 'app', actor: 'you', scope: 'you' };
export const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const roots: string[] = [];
export function removeWorlds(): void {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
}

export interface World { record: RecordStore; S: string }

export async function worldWithClaudeTranscript(entries: object[]): Promise<World> {
  const root = mkdtempSync(join(tmpdir(), 'deep-4421-'));
  roots.push(root);
  const store = await openEvidenceStore({ root: join(root, 'evidence'), now: () => T0 });
  const record = await openRecord({ path: join(root, 'record.db'), now: () => T0, evidence: store, readers: transcriptReaders });
  const S = ulidAt(T0);
  await record.append({ writer: 'hook', actor: 'you', scope: 'you', session: S, project: 'shop' }, { v: 1, id: ulidAt(T0), kind: 'session.start', ts: T0, data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: S } });
  const bytes = new Uint8Array(Buffer.from(entries.map((e) => JSON.stringify(e)).join('\n') + '\n'));
  const put = await store.connect({ role: 'deepbuild', via: 'capture' }).put({ bytes, kind: 'transcript', source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
  if (put.status !== 'stored') throw Error('transcript not stored');
  await record.append(you, { v: 1, id: ulidAt(T0), kind: 'transcript.archived', ts: T0, data: { session: `session:${S}`, evidence: put.evidence.sha256 } });
  return { record, S };
}

export const bashCall = (n: number, command: string, output: string): object[] => [
  { type: 'assistant', uuid: `c${n}`, message: { role: 'assistant', content: [{ type: 'tool_use', id: `toolu${n}`, name: 'Bash', input: { command } }] } },
  { type: 'user', uuid: `r${n}`, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu${n}`, content: output }] } },
];
export const youSaid = (uuid: string, text: string): object => ({ type: 'user', uuid, message: { role: 'user', content: text } });

export async function applyLearned(world: World, data: { target: string; diff: string; at: string; quote: string }): Promise<string> {
  const id = ulidAt(T0 + 1000);
  await world.record.append(core, {
    v: 1, id, kind: 'learn.applied', ts: T0 + 1000,
    data: { replay: null, supersedes: null, layer: 'learned', target: data.target, diff: data.diff, evidence: [{ at: data.at, quote: data.quote }], scope: `session:${world.S}`, applied_by: 'rule:localfirst' } as never,
  });
  return id;
}

export async function learnedState(world: World, id: string): Promise<unknown> {
  return (await world.record.table('learned_layer')).rows.find((r) => r.id === id)?.state;
}

export async function startSliceText(world: World): Promise<string> {
  return JSON.stringify(await world.record.startSlice(world.S));
}
