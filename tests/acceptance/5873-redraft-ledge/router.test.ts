import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, Replica, SESSION, TIMEOUT, brief, inputRows, onMac, platformerDocument, reasonFields, reasonName, useDeepDrive, useScratch, type JsonObject } from './helpers.ts';

const bin = useDeepDrive();
const scratch = useScratch();
const VIEW = { role: 'application', name: 'Moves' };
const RECORD_WITH_ASK = join(REPO, 'crates', 'deep-replica', 'fixtures', 'plain-words.events.jsonl');

const noneOr = (v: unknown): unknown => (v === null || v === undefined || v === 'none' ? 'none' : v);

function onTheReferenceReplica(): void {
  if (!onMac) throw Error('INCONCLUSIVE: the replica drives keys and pointers on macOS only (crates/deep-replica/src/deep_drive.rs); this criterion is not run here');
}

async function rowsAfter(launch: JsonObject, acts: JsonObject[]): Promise<JsonObject[]> {
  const r = await Replica.launch(bin(), scratch());
  await r.must('launching', { call: 'launch', launch });
  await r.must('showing the ledge', { call: 'show', show: { session: SESSION, document: platformerDocument(true) } });
  for (const act of acts) await r.must(`acting ${brief(act, 200)}`, { call: 'act', locator: VIEW, act });
  const closed = await r.must('closing', { call: 'close' });
  await r.stop();
  const path = (closed['trace'] as JsonObject | undefined)?.['path'];
  expect(typeof path, `close names the trace's path: ${brief(closed, 800)}`).toBe('string');
  return inputRows(path as string);
}

describe('#5873 AC2: the replica\'s trace says where the router and the control dropped an input', () => {
  it('AC2 a press sent while the question card presents reads dropped router with card_presented and no entry', async () => {
    onTheReferenceReplica();
    const rows = await rowsAfter({ from: 'fixture', fixture: RECORD_WITH_ASK }, [{ kind: 'press', keys: 'space' }]);
    const row = rows.find((x) => x['kind'] !== 'look');
    expect(row, `one input row for the press: ${brief(rows, 1500)}`).toBeDefined();
    expect({ dropped: row!['dropped'], why: reasonName(row!['why']), entry: noneOr(row!['entry']) }, `the row: ${brief(row)}`).toEqual({ dropped: 'router', why: 'card_presented', entry: 'none' });
  }, TIMEOUT);

  it('AC2 a press of a key the current context doesn\'t map reads dropped control with no_action naming the key and the context, and a look sent with the pointer unlocked reads pointer_unlocked', async () => {
    onTheReferenceReplica();
    const rows = await rowsAfter({ from: 'empty' }, [{ kind: 'press', keys: 'i' }, { kind: 'hover' }]);
    const key = rows.find((x) => x['kind'] !== 'look');
    expect(key, `an input row for the press of KeyI: ${brief(rows, 1500)}`).toBeDefined();
    expect({ dropped: key!['dropped'], why: reasonName(key!['why']), entry: noneOr(key!['entry']), action: noneOr(key!['action']) }, `the KeyI row: ${brief(key)}`).toEqual({ dropped: 'control', why: 'no_action', entry: 'none', action: 'none' });
    const named = reasonFields(key!['why']);
    expect({ key: named['key'], context: named['context'] }, 'no_action names the key and the context').toEqual({ key: 'KeyI', context: 'play' });
    const look = rows.find((x) => x['kind'] === 'look');
    expect(look, `an input row for the look: ${brief(rows, 1500)}`).toBeDefined();
    expect(reasonName(look!['why']), `the look row: ${brief(look)}`).toBe('pointer_unlocked');
  }, TIMEOUT);
});
