import { describe, expect, it } from 'vitest';
import { Replica, TIMEOUT, brief, fixtureRecord, inputRows, nodesOf, onMac, platformerDocument, reasonFields, reasonName, useDeepDrive, useScratch, type JsonObject, type JsonValue } from './helpers.ts';

const AC2 = '#5873.9c63f7e4';
const bin = useDeepDrive();
const scratch = useScratch();

const WITH_OPEN_ASK = { record: fixtureRecord('quiet-busy.events.jsonl'), session: '01MCBH59BR567E65G5ZMQVD50Y', ask: '01MCBW7YZCGYM6Y0BNSJM4QHVB' };
const WITH_SESSIONS = { record: fixtureRecord('plain-words.events.jsonl'), session: '01PWHEAD000000000000000001' };

const noneOr = (v: JsonValue | undefined): JsonValue => (v === null || v === undefined || v === 'none' ? 'none' : v);

function onTheReferenceReplica(): void {
  if (!onMac) throw Error('INCONCLUSIVE: the replica drives keys and pointers on macOS only (crates/deep-replica/src/deep_drive.rs); this criterion is not run here');
}

async function ledgeHoldingTheKeyboard(record: string, session: string): Promise<{ r: Replica; centre: [number, number] }> {
  const r = await Replica.launch(bin(), scratch());
  await r.must('launching on the fixture record', { call: 'launch', launch: { from: 'fixture', fixture: record } });
  await r.open(`session/${session}`);
  await r.must('showing the ledge on the session\'s page', { call: 'show', show: { session, document: platformerDocument() } });
  const seen = await r.must('seeing the window', { call: 'see' });
  const snapshot = (seen['snapshot'] ?? seen) as JsonObject;
  const panel = nodesOf(snapshot['tree'] ?? snapshot).find((n) => n.name === 'Written by an agent' && n.bounds.length === 4 && n.bounds[2]! > 0 && n.bounds[3]! > 0);
  expect(panel, `the window draws the ledge under the group Written by an agent: ${brief(seen, 2000)}`).toBeDefined();
  const [x, y, w, h] = panel!.bounds as [number, number, number, number];
  const centre: [number, number] = [Math.round(x + w / 2), Math.round(y + h / 2)];
  await r.must('clicking the ledge so it holds the keyboard', { call: 'act', act: { kind: 'click', point: centre } });
  return { r, centre };
}

async function closedRows(r: Replica): Promise<JsonObject[]> {
  const closed = await r.must('closing', { call: 'close' });
  await r.stop();
  const path = (closed['trace'] as JsonObject | undefined)?.['path'];
  expect(typeof path, `close names the trace's path: ${brief(closed, 800)}`).toBe('string');
  return inputRows(path as string);
}

describe(`${AC2} the replica's trace says where the router and the control dropped an input`, () => {
  it(`${AC2} a press sent while the question card presents reads dropped router with card_presented and no entry`, async () => {
    onTheReferenceReplica();
    const { r } = await ledgeHoldingTheKeyboard(WITH_OPEN_ASK.record, WITH_OPEN_ASK.session);
    await r.open(`ask/${WITH_OPEN_ASK.ask}`);
    await r.must('pressing Space with no locator while the card presents', { call: 'act', act: { kind: 'press', keys: 'space' } });
    const rows = await closedRows(r);
    const row = rows.find((x) => x['kind'] !== 'look');
    expect(row, `one input row for the press: ${brief(rows, 1500)}`).toBeDefined();
    expect({ dropped: row!['dropped'], why: reasonName(row!['why']), entry: noneOr(row!['entry']) }, `the row: ${brief(row)}`).toEqual({ dropped: 'router', why: 'card_presented', entry: 'none' });
  }, TIMEOUT);

  it(`${AC2} with the ledge holding the keyboard, a press of a key its context doesn't map reads dropped control with no_action naming the key and the context, and a look with the pointer unlocked reads pointer_unlocked`, async () => {
    onTheReferenceReplica();
    const { r, centre } = await ledgeHoldingTheKeyboard(WITH_SESSIONS.record, WITH_SESSIONS.session);
    await r.must('pressing i with no locator', { call: 'act', act: { kind: 'press', keys: 'i' } });
    await r.must('moving the pointer over the ledge', { call: 'act', act: { kind: 'hover', point: [centre[0] + 12, centre[1] + 8] } });
    const rows = await closedRows(r);
    const key = rows.find((x) => x['kind'] !== 'look' && reasonFields(x['why'])['key'] === 'KeyI') ?? rows.find((x) => x['kind'] !== 'look');
    expect(key, `an input row for the press of KeyI: ${brief(rows, 1500)}`).toBeDefined();
    expect({ dropped: key!['dropped'], why: reasonName(key!['why']), entry: noneOr(key!['entry']), action: noneOr(key!['action']) }, `the KeyI row: ${brief(key)}`).toEqual({ dropped: 'control', why: 'no_action', entry: 'none', action: 'none' });
    const named = reasonFields(key!['why']);
    expect({ key: named['key'], context: named['context'] }, 'no_action names the key and the context').toEqual({ key: 'KeyI', context: 'play' });
    const look = rows.find((x) => x['kind'] === 'look');
    expect(look, `an input row for the look: ${brief(rows, 1500)}`).toBeDefined();
    expect(reasonName(look!['why']), `the look row: ${brief(look)}`).toBe('pointer_unlocked');
  }, TIMEOUT);
});
