import { describe, expect, it } from 'vitest';
import {
  DOC, P1, P2, Script, TIMEOUT, arr, atStep, caught, criterion, isLockEnd, isObject, isRelease, listed, logicOf, named, none, obj, prebuild, presented, putEvidence, runShow,
  same, scenario, show, trackOf, useTemp, valuesAt, word, type Entry, type JsonObject, type Rect,
} from './helpers.ts';
import { FIRE, NORTH, TAG, WALK, contextPiece, focusPiece, lockPiece, walkPiece, type Piece } from './fixtures.ts';

const CRITERION = "Every fixture above replayed at 30, 60 and 120 frames a second gives one input track hash, and tags 3 and 4 match the read region's layout digest; a planted release stamped by frames gives another hash at 30 than at 120 and fails, naming the entry";
const AC = criterion(6, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const RATES = [30, 60, 120];
const INSIDE_STEP = 0.37;
const CENTRE: [number, number] = [240, 120];
const ELSEWHERE: [number, number] = [P2[0] + 100, 100];
const PLANTED = 'actions_release_by_frames';
const REGISTRY = 'control@1';

interface Fixture { name: string; piece: () => Piece; panels?: Record<string, Rect>; play: (s: Script) => void; holds: (e: Entry[]) => boolean }
const FIXTURES: Fixture[] = [
  { name: 'the walk fixture', piece: walkPiece, play: (s) => { s.key('KeyW', 'down', atStep(120)); s.key('KeyW', 'up', atStep(180)); }, holds: (e) => e.some((x) => isRelease(x, WALK)) },
  { name: 'the contexts fixture', piece: contextPiece, play: (s) => { s.key('KeyW', 'down', atStep(100)); s.key('KeyW', 'up', atStep(200)); }, holds: (e) => e.some((x) => isRelease(x, NORTH)) },
  {
    name: 'the lock fixture', piece: lockPiece,
    play: (s) => { s.click(CENTRE, atStep(200)); s.key('KeyF', 'down', atStep(250)); s.key('Escape', 'down', atStep(300)); s.key('Escape', 'up', atStep(300.5)); s.key('KeyF', 'up', atStep(330)); },
    holds: (e) => e.some(isLockEnd) && e.some((x) => isRelease(x, FIRE)),
  },
  {
    name: 'the focus fixture', piece: focusPiece, panels: { p1: P1, p2: P2 },
    play: (s) => { s.click(CENTRE, atStep(200)); s.key('KeyF', 'down', atStep(250)); s.click(ELSEWHERE, atStep(300), 'p2'); s.key('KeyF', 'up', atStep(320), 'p2'); s.click(CENTRE, atStep(400)); },
    holds: (e) => e.some((x) => isRelease(x, FIRE)),
  },
];

interface Replay { hz: number; hash: string; entries: Entry[] }
function replay(f: Fixture, hz: number, planted?: string): Replay {
  const evidence = temp();
  const { document, programs } = f.piece();
  for (const p of programs) putEvidence(evidence, p.bytes);
  const s = new Script(atStep(INSIDE_STEP));
  const shown = s.present(DOC(1), document);
  f.play(s);
  const track = s.track(DOC(1), s.now + atStep(10));
  const r = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls, { hz, ...(f.panels ? { panels: f.panels } : {}), ...(planted ? { planted } : {}) }), `${f.name} at ${hz} frames a second${planted ? `, planted ${planted}` : ''}`, planted ? `knows the planted program ${planted} (README: Wrong programs)` : '');
  presented(r[shown]!, f.name);
  const held = trackOf(r[track]!, `${f.name} at ${hz} frames a second`);
  return { hz, hash: held.hash, entries: held.entries };
}

function rateFailures(f: Fixture, runs: Replay[]): string[] {
  const failures: string[] = [];
  for (const run of runs) if (!f.holds(run.entries)) failures.push(`${f.name} at ${run.hz} frames a second holds no release or lock end it should: ${listed(run.entries)}`);
  const [slow, , fast] = runs;
  if (slow && fast && slow.hash !== fast.hash) {
    const at = Array.from({ length: Math.max(slow.entries.length, fast.entries.length) }, (_, i) => i).find((i) => slow.entries[i]?.t !== fast.entries[i]?.t || !same(slow.entries[i]?.value, fast.entries[i]?.value));
    const text = (e: Entry | undefined): string => (e ? named(e) : 'no entry');
    failures.push(`${f.name}: the track hash at 30 frames a second is ${slow.hash} and at 120 ${fast.hash}; the first entry that differs between 30 and 120 frames a second is entry ${String(at)}: at 30, ${text(at === undefined ? undefined : slow.entries[at])}; at 120, ${text(at === undefined ? undefined : fast.entries[at])}`);
  }
  if (new Set(runs.map((r) => r.hash)).size !== 1) failures.push(`${f.name}: the track hashes at ${runs.map((r) => `${r.hz} frames a second ${r.hash}`).join(', ')} are not one`);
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

describe(`${AC} the replays and the read region`, () => {
  it(`${AC} every fixture above replayed at 30, 60 and 120 frames a second gives one input track hash`, () => {
    const failures = FIXTURES.flatMap((f) => rateFailures(f, RATES.map((hz) => replay(f, hz))));
    none(failures, 'the fixtures at three frame rates');
  }, TIMEOUT);

  it(`${AC} tags 3 and 4 match the read region's layout digest`, () => {
    const evidence = temp();
    const { document, programs } = lockPiece();
    for (const p of programs) putEvidence(evidence, p.bytes);
    const s = new Script();
    const shown = s.present(DOC(1), document);
    FIXTURES[2]!.play(s);
    const logic = s.logic(DOC(1), 360);
    const r = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls), 'the lock fixture read by its logic');
    presented(r[shown]!, 'the lock fixture');
    const steps = logicOf(r[logic]!, 'the logic run');
    const read = (k: number): number[] => valuesAt(steps, k, 'read', 'the logic run');
    const failures: string[] = [];
    const reads = (k: number, want: number[], what: string): void => {
      if (!same(read(k), want) && !same(read(k + 1), want)) failures.push(`${what}: steps ${k} and ${k + 1} read [${read(k).join(', ')}] and [${read(k + 1).join(', ')}], want [${want.join(', ')}] in the entry's 16 B`);
    };
    reads(300, [TAG.lockEnd, 0, 0, 0], 'the lock end, tag 4 with cause 0 for Esc');
    reads(330, [TAG.release, FIRE, 0, 0], 'fire\'s release, tag 3 with fire\'s index');
    const [reg] = runShow({ evidence: temp(), calls: [{ call: 'registries' }] }, 'registries');
    const row = arr(reg!['registries'], 'registries').filter(isObject).find((o) => o['name'] === REGISTRY);
    const kit = arr(row?.['entries'], `${REGISTRY}.entries`).filter(isObject).find((e) => e['name'] === 'actions')?.['kit'];
    const part = (isObject(kit) && Array.isArray(kit['rules']) ? kit['rules'] : []).filter(isObject).find((x) => x['rule'] === 'read_region');
    if (part?.['verdict'] !== 'PASS') failures.push(`the actions kind's kit part read_region is ${show(part ?? null)}, want PASS: its read region by layout digest is its value fields`);
    const listedActions = kindsListed().find((e) => e['name'] === 'actions');
    const value = isObject(listedActions?.['value']) ? listedActions['value'] : {};
    const fields = obj(value['value'] ?? null, `deep_kinds' actions value fields (${show(value, 400)})`);
    const region = obj(value['read_region'] ?? null, 'deep_kinds\' actions read_region');
    if (region['bytes'] !== 16) failures.push(`the actions read region is ${show(region['bytes'] ?? null)} B an entry, want 16 B as before`);
    if (!Object.keys(fields).some((k) => word('cause').test(k))) failures.push(`the actions value fields, whose layout digest is the read region's, name no word for tag 4's cause: ${show(fields)}`);
    none(failures, 'tags 3 and 4 in the read region');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a release stamped by frames gives another hash at 30 than at 120 and fails, naming the entry`, () => {
    const walk = FIXTURES[0]!;
    const runs = [30, 120].map((hz) => replay(walk, hz, PLANTED));
    expect(runs[0]!.hash, `planted ${PLANTED} gives another hash at 30 than at 120 frames a second`).not.toBe(runs[1]!.hash);
    caught(rateFailures(walk, [runs[0]!, runs[0]!, runs[1]!]), new RegExp(`differs between 30 and 120 frames a second is entry \\d+: at 30, the entry \\{control: moves, step [\\d.]+, value \\{"release":${WALK}\\}\\}`), `planted ${PLANTED}`);
  }, TIMEOUT);
});
