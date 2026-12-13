import { describe, expect, it } from 'vitest';
import {
  STEP, TIMEOUT, advanceOp, arr, atStep, caught, criterion, isLook, isObject, isStick, listed, lookOp, named, none, obj, padOp, prebuild, runInput, runShow, same, show,
  useTemp, word, type Entry, type InputRun, type JsonObject,
} from './helpers.ts';
import { AIM, CENTRED, DIAGONAL, LATER_MOTIONS, LOOK_MOTIONS, axisStick, fineStick, lookPiece, radialStick, sweep, type Piece } from './fixtures.ts';

const CRITERION = "Every stick and look fixture replayed at 30, 60 and 120 frames a second gives one input track hash, and a fine stick's and a look's read regions match the layout digest; a planted fine stick that writes an entry each frame instead of at most once a step gives another hash at 30 than at 120 and fails, naming the entry";
const AC = criterion(5, CRITERION);

prebuild('deep-show', 'deep-input');
const temp = useTemp();

const RATES = [30, 60, 120];
const INSIDE = 0.37;
const PLANTED = 'stick_fine_writes_each_frame';
const REGISTRY = 'control@1';

const looks = (unaccelerated: boolean): JsonObject[] => [
  lookOp(LOOK_MOTIONS[0]!, atStep(300.25), unaccelerated), lookOp(LOOK_MOTIONS[1]!, atStep(300.5), unaccelerated),
  ...LATER_MOTIONS.map(([k, m]) => lookOp(m, atStep(k), unaccelerated)), advanceOp(atStep(330)),
];
interface Fixture { name: string; piece: () => Piece; ops: JsonObject[]; holds: (e: Entry[]) => boolean }
const rawIs = (e: Entry, raw: boolean): boolean => isLook(e) && isObject(e.value) && e.value['raw'] === raw;
const FIXTURES: Fixture[] = [
  { name: 'the fine stick', piece: fineStick, ops: [padOp(AIM, atStep(120 + INSIDE)), advanceOp(atStep(150))], holds: (e) => e.some(isStick) },
  { name: 'the radial stick', piece: radialStick, ops: [padOp(DIAGONAL, atStep(60 + INSIDE)), padOp(CENTRED, atStep(120 + INSIDE)), advanceOp(atStep(150))], holds: (e) => e.filter(isStick).length === 2 },
  { name: 'the axis stick', piece: axisStick, ops: [padOp(DIAGONAL, atStep(60 + INSIDE)), padOp(CENTRED, atStep(120 + INSIDE)), advanceOp(atStep(150))], holds: (e) => e.filter(isStick).length === 2 },
  { name: 'the fine stick swept for 1 s', piece: fineStick, ops: [...sweep(1, atStep(INSIDE)).map((r) => padOp(r.value, r.t)), advanceOp(atStep(90))], holds: (e) => e.some(isStick) },
  { name: 'the look before acceleration', piece: lookPiece, ops: looks(true), holds: (e) => e.some((x) => rawIs(x, true)) && !e.some((x) => rawIs(x, false)) },
  { name: 'the look with the unaccelerated source withheld', piece: lookPiece, ops: looks(false), holds: (e) => e.some((x) => rawIs(x, false)) && !e.some((x) => rawIs(x, true)) },
];
const SWEPT = FIXTURES[3]!;

function rateFailures(f: Fixture, runs: InputRun[]): string[] {
  const failures: string[] = [];
  for (const run of runs) {
    if (!f.holds(run.track)) failures.push(`${f.name} at ${run.fps} frames a second holds not the entries it should: ${listed(run.track.slice(0, 6))}`);
    const perStep = new Map<number, number>();
    for (const e of run.track.filter(isStick)) perStep.set(Math.floor(e.t / STEP), (perStep.get(Math.floor(e.t / STEP)) ?? 0) + 1);
    const twice = [...perStep.entries()].find(([, n]) => n > 1);
    if (twice) failures.push(`${f.name} at ${run.fps} frames a second writes ${twice[1]} stick entries in step ${twice[0]}, want at most one a step`);
  }
  const slow = runs.find((r) => r.fps === 30);
  const fast = runs.find((r) => r.fps === 120);
  if (slow && fast && slow.hash !== fast.hash) {
    const at = Array.from({ length: Math.max(slow.track.length, fast.track.length) }, (_, i) => i).find((i) => slow.track[i]?.t !== fast.track[i]?.t || !same(slow.track[i]?.value, fast.track[i]?.value));
    const text = (e: Entry | undefined): string => (e ? named(e) : 'no entry');
    failures.push(`${f.name}: the track hash at 30 frames a second is ${slow.hash} and at 120 ${fast.hash}; the first entry that differs between 30 and 120 frames a second is entry ${String(at)}: at 30, ${text(at === undefined ? undefined : slow.track[at])}; at 120, ${text(at === undefined ? undefined : fast.track[at])}`);
  }
  if (new Set(runs.map((r) => r.hash)).size !== 1) failures.push(`${f.name}: the track hashes at ${runs.map((r) => `${r.fps} frames a second ${r.hash}`).join(', ')} are not one`);
  return failures;
}

function kindsListed(): JsonObject[] {
  const entries: JsonObject[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 40; page++) {
    const [reply] = runShow({ evidence: temp(), calls: [{ call: 'deep_kinds', op: 'list', registry: REGISTRY, ...(cursor ? { cursor } : {}) }] }, `deep_kinds list ${REGISTRY}, page ${page}`);
    expect(reply!['code'], `deep_kinds lists ${REGISTRY}: ${show(reply, 600)}`).toBeUndefined();
    for (const row of arr(reply!['registries'], 'deep_kinds: registries').filter(isObject)) if (row['name'] === REGISTRY && Array.isArray(row['entries'])) entries.push(...row['entries'].filter(isObject));
    if (typeof reply!['next'] !== 'string') return entries;
    cursor = reply!['next'];
  }
  return expect.fail(`deep_kinds list ${REGISTRY} has more than 40 pages`);
}

describe(`${AC} the replays and the read regions`, () => {
  it(`${AC} every stick and look fixture replayed at 30, 60 and 120 frames a second gives one input track hash`, () => {
    none(FIXTURES.flatMap((f) => rateFailures(f, runInput(f.piece().document, RATES, f.ops, f.name))), 'the fixtures at three frame rates');
  }, TIMEOUT);

  it(`${AC} a fine stick's and a look's read regions match the layout digest`, () => {
    const failures: string[] = [];
    const [reg] = runShow({ evidence: temp(), calls: [{ call: 'registries' }] }, 'registries');
    const row = arr(reg!['registries'], 'registries').filter(isObject).find((o) => o['name'] === REGISTRY);
    const kit = arr(row?.['entries'], `${REGISTRY}.entries`).filter(isObject).find((e) => e['name'] === 'actions')?.['kit'];
    const part = (isObject(kit) && Array.isArray(kit['rules']) ? kit['rules'] : []).filter(isObject).find((x) => x['rule'] === 'read_region');
    if (part?.['verdict'] !== 'PASS') failures.push(`the actions kind's kit part read_region is ${show(part ?? null)}, want PASS: its read region's layout digest is its value fields'`);
    const listedActions = kindsListed().find((e) => e['name'] === 'actions');
    const value = isObject(listedActions?.['value']) ? listedActions['value'] : {};
    const fields = obj(value['value'] ?? null, `deep_kinds' actions value fields (${show(value, 400)})`);
    const region = obj(value['read_region'] ?? null, 'deep_kinds\' actions read_region');
    if (region['bytes'] !== 16) failures.push(`the actions read region is ${show(region['bytes'] ?? null)} B an entry, want 16 B as before`);
    if (!Object.keys(fields).some((k) => word('raw').test(k))) failures.push(`the actions value fields, whose layout digest is the read region's, name no word for a look's raw bit in its second u32: ${show(fields)}`);
    none(failures, 'the fine stick\'s and the look\'s read regions');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a fine stick that writes an entry each frame instead of at most once a step gives another hash at 30 than at 120 and fails, naming the entry`, () => {
    const runs = runInput(SWEPT.piece().document, [30, 120], SWEPT.ops, `${SWEPT.name}, planted ${PLANTED}`, PLANTED);
    expect(runs[0]!.hash, `planted ${PLANTED} gives another hash at 30 than at 120 frames a second`).not.toBe(runs[1]!.hash);
    caught(rateFailures(SWEPT, runs), /differs between 30 and 120 frames a second is entry \d+: at 30, (the entry \{control: moves, step [\d.]+, value \{"stick":"left","x":-?\d+,"y":-?\d+\}\}|no entry); at 120, the entry \{control: moves/, `planted ${PLANTED}`);
  }, TIMEOUT);
});
