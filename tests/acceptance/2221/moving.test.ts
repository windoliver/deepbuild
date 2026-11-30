import { expect, it } from 'vitest';
import {
  DOC, LIFT_KIND, PACKS, TILT, board, channel, field, flicks, installed, issues, item, naming, packAt, present, run, scenario, show, tempDir, useSuite, writeLift,
  type Issue, type JsonObject, type PackFixture,
} from './helpers.ts';

const suite = useSuite();
const PLANTED = 'kind_rules_reads_authored';

const ARMS: { id: string; doc: string; angle: number; keys: [number, number][] | null }[] = [
  { id: 'a1', doc: DOC.a, angle: 10, keys: [[0, 10], [4, 90]] },
  { id: 'a2', doc: DOC.b, angle: 10, keys: [[0, 10], [2, 80], [4, 10]] },
  { id: 'a3', doc: DOC.c, angle: 10, keys: [[0, 10], [4, 50]] },
  { id: 'a4', doc: DOC.d, angle: 70, keys: null },
];

function armBoard(lift: PackFixture, arm: (typeof ARMS)[number]): JsonObject {
  return board(`Arm ${arm.id}`, [packAt(lift)], [item(arm.id, LIFT_KIND, { angle: arm.angle }, 'a0', [20, 20])],
    arm.keys ? { channels: { swing: channel(`items/${arm.id}/params/angle`, arm.keys) } } : {});
}

function shownWith(planted?: string): Record<string, Issue[]> {
  const root = suite.dir();
  const lift = writeLift(tempDir(root, 'packs'));
  const calls = [PACKS, ...ARMS.map((arm) => present(arm.doc, armBoard(lift, arm)))];
  const [packs, ...shown] = run(suite.bin(), scenario(tempDir(root, 'evidence'), calls, { packs: [lift], ...(planted ? { planted } : {}) }));
  installed(packs!, lift);
  return Object.fromEntries(ARMS.map((arm, k) => [arm.id, issues(shown[k]!, arm.id)]));
}

const tilt = (list: Issue[], id: string): Issue[] => naming(list, id).filter((i) => i.code === TILT);
const unread = (list: Issue[]): JsonObject[] => list.filter((i) => i.code === 'not_run').map((i) => i.raw);

it('#2221.f78fe332 lift.tilt at 0s..4s reads each moving angle at each time and names the first failing time: a1 rising 10 to 90 fails at 3s, a2 peaking at 80 at 2s fails at 2s, a3 staying under 60 passes, a4 at rest at 70 fails at 0s', () => {
  const byArm = shownWith();
  const expected: Record<string, number | null> = { a1: flicks(3), a2: flicks(2), a3: null, a4: flicks(0) };
  for (const [id, t] of Object.entries(expected)) {
    const all = byArm[id]!;
    const listed = show(all.map((i) => i.raw), 4000);
    expect(unread(all), `lift.tilt on ${id} is read, never left unread: ${listed}`).toEqual([]);
    const found = tilt(all, id);
    if (t === null) {
      expect(found.map((i) => i.raw), `${id}'s angle stays at 60 or under at every time, so lift.tilt holds: ${listed}`).toEqual([]);
      continue;
    }
    expect(found.length, `lift.tilt fails once on ${id}, read no further after its first failing time: ${listed}`).toBe(1);
    expect(found[0]!.ids, `the issue names ${id}`).toEqual([id]);
    expect(field(found[0]!, 't'), `${id}'s first failing time, in flicks: ${listed}`).toBe(t);
  }
}, 7_200_000);

it(`#2221.f78fe332 the planted ${PLANTED}, reading each param's authored value at every time, passes the moving a1 and a2 that the right check fails`, () => {
  const byArm = shownWith(PLANTED);
  for (const id of ['a1', 'a2']) {
    const all = byArm[id]!;
    const listed = show(all.map((i) => i.raw), 4000);
    expect(unread(all), `the planted check reads lift.tilt on ${id}: ${listed}`).toEqual([]);
    expect(tilt(all, id).map((i) => i.raw), `the planted check passes ${id}, authored at 10, though its channel moves it past 60: ${listed}`).toEqual([]);
  }
  const a4 = byArm['a4']!;
  expect(tilt(a4, 'a4').map((i) => field(i, 't')), `the planted check still fails a4, authored at 70 and unmoved, at 0s: ${show(a4.map((i) => i.raw))}`).toEqual([flicks(0)]);
}, 7_200_000);
