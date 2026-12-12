import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord, testStorage, type EventInput, type RecordStore } from '../src/index.js';
import { event, hook, seqAt, T0, ulidAt } from './events.js';

export const verdictOf = (claim: EventInput, at: number, sha: string): EventInput => ({
  ...event('verdict.made', at, undefined, { claim: `claim:${claim.id}`, verdict: `verdict:${ulidAt(at)}` }), evidence: [sha],
});

export const open: RecordStore[] = [];
const roots: string[] = [];
afterEach(async () => {
  for (const r of open.splice(0)) await r.close();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

export function evidenceStore() {
  const root = mkdtempSync(join(tmpdir(), 'deep-record-2539-'));
  roots.push(root);
  return openEvidenceStore({ root, now: () => T0 });
}

export async function gatedRecord() {
  const storage = testStorage();
  const store = await evidenceStore();
  const put = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: Buffer.from('a run log'), kind: 'log', source: 'test', redaction: 'complete', license: { name: 'record', allows: [] } });
  if (put.status !== 'stored') throw Error(put.reason);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const r = await openRecord({ path: 'record.db', now: () => T0, storage, evidence: { ...store, sync: async (named: readonly string[]) => { await gate; await store.sync(named); } }, commitEach: true });
  return { r, release, sha: put.evidence.sha256, storage };
}

export async function claimed(r: RecordStore, at: number): Promise<{ S: string; claim: EventInput }> {
  const S = ulidAt(at);
  await r.append(hook(S), event('session.start', at, undefined));
  await r.append(hook(S), event('user.ask', at + 1, seqAt(at + 1), { msg: 1 }));
  const claim = event('claim.made', at + 2, undefined);
  await r.append({ ...hook(S), writer: 'app' }, claim);
  return { S, claim };
}

export function watched(p: Promise<unknown>): { settled: boolean } {
  const state = { settled: false };
  const finish = () => { state.settled = true; };
  void p.then(finish, finish);
  return state;
}
