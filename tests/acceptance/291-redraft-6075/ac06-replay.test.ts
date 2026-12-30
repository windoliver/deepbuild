import { describe, expect, it } from 'vitest';
import { FIRE, NORTH, TAG, WALK, contextPiece, focusPiece, lockPiece, walkPiece, type Piece } from './fixtures.ts';
import {
  DOC, FLICKS, IN_P1, IN_P2, P1, P2, TIMEOUT, arr, atStep, caught, criterion, isLockEnd, isObject, isPress, isRelease, listed, logicOf, named, none,
  obj, prebuild, presented, putEvidence, runShow, scenario, sha256, show, Script, trackOf, useTemp, valuesAt,
  type Entry, type JsonObject, type LogicStep, type Rect,
} from './helpers.ts';

const C6 = criterion(6, `Every fixture above replayed at 30, 60 and 120 frames a second gives one input track hash, and tags 3 and 4 match the read region's layout digest; a planted release stamped by frames gives another hash at 30 than at 120 and fails, naming the entry`);

prebuild();
const temp = useTemp();

const RATES = [30, 60, 120] as const;
const BETWEEN_FRAMES = -Math.round(0.012 * FLICKS);

interface Fixture { name: string; doc: string; shown: { doc: string; piece: Piece; panel: string }[]; panels?: Record<string, Rect>; play: (s: Script) => void; holds: (track: Entry[]) => string[] }

const expectOne = (track: Entry[], what: string, test: (e: Entry) => boolean): string[] => {
  const found = track.filter(test);
  return found.length === 1 ? [] : [`the track holds ${found.length} ${what}, not one: ${listed(track)}`];
};

const FIXTURES: Fixture[] = [
  {
    name: 'walk', doc: DOC(1), shown: [{ doc: DOC(1), piece: walkPiece(), panel: 'p1' }],
    play: (s) => { s.key('KeyW', 'down', atStep(120)); s.key('KeyW', 'up', atStep(180)); },
    holds: (t) => [...expectOne(t, "walk's press", (e) => isPress(e, WALK)), ...expectOne(t, "walk's release", (e) => isRelease(e, WALK))],
  },
  {
    name: 'contexts', doc: DOC(2), shown: [{ doc: DOC(2), piece: contextPiece(), panel: 'p1' }],
    play: (s) => { s.key('KeyW', 'down', atStep(100)); s.key('KeyW', 'up', atStep(200)); },
    holds: (t) => [...expectOne(t, "north's press", (e) => isPress(e, NORTH)), ...expectOne(t, "north's release", (e) => isRelease(e, NORTH))],
  },
  {
    name: 'lock', doc: DOC(3), shown: [{ doc: DOC(3), piece: lockPiece(), panel: 'p1' }],
    play: (s) => {
      s.click(IN_P1, atStep(50));
      s.key('KeyF', 'down', atStep(200));
      s.key('Escape', 'down', atStep(300));
      s.key('Escape', 'up', atStep(305));
      s.key('KeyF', 'up', atStep(330));
    },
    holds: (t) => [...expectOne(t, "fire's press", (e) => isPress(e, FIRE)), ...expectOne(t, "fire's release", (e) => isRelease(e, FIRE)), ...expectOne(t, 'lock end', isLockEnd)],
  },
  {
    name: 'focus', doc: DOC(4), panels: { p1: P1, p2: P2 },
    shown: [{ doc: DOC(4), piece: focusPiece(), panel: 'p1' }, { doc: DOC(5), piece: walkPiece('other'), panel: 'p2' }],
    play: (s) => {
      s.click(IN_P1, atStep(20));
      s.key('KeyF', 'down', atStep(200));
      s.click(IN_P2, atStep(300), 'p2');
      s.key('KeyF', 'up', atStep(320), 'p2');
      s.click(IN_P1, atStep(400));
    },
    holds: (t) => [...expectOne(t, "fire's press", (e) => isPress(e, FIRE)), ...expectOne(t, "fire's release", (e) => isRelease(e, FIRE))],
  },
];

interface Replay { fps: number; hash: string; track: Entry[]; steps: LogicStep[] }

function replay(f: Fixture, fps: number, planted?: string): Replay {
  const evidence = temp();
  const s = new Script(BETWEEN_FRAMES);
  const shown = f.shown.map((d) => {
    for (const prog of d.piece.programs) putEvidence(evidence, prog.bytes);
    return s.present(d.doc, d.piece.document);
  });
  f.play(s);
  const track = s.track(f.doc);
  const logic = s.logic(f.doc, 420);
  const what = `the ${f.name} fixture at ${fps} frames a second${planted ? ` under ${planted}` : ''}`;
  const r = runShow(scenario(evidence, f.shown.map((d) => ({ doc: d.doc, panel: d.panel })), s.calls, { hz: fps, ...(f.panels ? { panels: f.panels } : {}), ...(planted ? { planted } : {}) }), what);
  for (const i of shown) presented(r[i]!, what);
  const held = trackOf(r[track]!, what);
  return { fps, hash: held.hash, track: held.entries, steps: logicOf(r[logic]!, what) };
}

function replayFailures(name: string, runs: Replay[]): string[] {
  const out: string[] = [];
  const first = runs[0]!;
  for (const run of runs.slice(1)) {
    if (run.hash === first.hash) continue;
    const n = Math.max(first.track.length, run.track.length);
    const i = [...Array(n).keys()].find((k) => {
      const a = first.track[k];
      const b = run.track[k];
      return !a || !b || a.t !== b.t || show(a.value) !== show(b.value) || a.control !== b.control;
    });
    const a = i === undefined ? undefined : first.track[i];
    const b = i === undefined ? undefined : run.track[i];
    out.push(`the ${name} fixture's track hashes ${first.hash} at ${first.fps} frames a second and ${run.hash} at ${run.fps}: at ${first.fps} ${a ? named(a) : 'no entry'}, at ${run.fps} ${b ? named(b) : 'no entry'}`);
  }
  return out;
}

describe(C6, () => {
  it(`${C6}: the walk, contexts, lock and focus fixtures each give one input track hash at 30, 60 and 120 frames a second`, () => {
    for (const f of FIXTURES) {
      const runs = RATES.map((fps) => replay(f, fps));
      none(f.holds(runs[1]!.track), `the ${f.name} fixture's track at 60 frames a second`);
      none(replayFailures(f.name, runs), `the ${f.name} fixture replayed`);
    }
  }, TIMEOUT * 4);

  it(`${C6}: tags 3 and 4 in the read region match the actions kind's read region layout digest`, () => {
    const evidence = temp();
    const [reply] = runShow(scenario(evidence, [], [{ call: 'registries', at: 1 }]), 'the registries');
    const regs = arr(obj(reply, 'the registries reply')['registries'], 'registries').filter((x): x is JsonObject => isObject(x));
    const control = regs.find((x) => x['name'] === 'control@1');
    expect(control, `control@1 is listed: ${regs.map((x) => String(x['name'])).join(', ')}`).toBeDefined();
    const actions = arr(control!['entries'], 'control@1 entries').filter((x): x is JsonObject => isObject(x)).find((x) => x['name'] === 'actions');
    expect(actions, 'control@1 lists the kind actions').toBeDefined();
    const value = obj(actions!['value'], 'the actions entry value');
    const fields = obj(value['value'], 'the actions kind value fields');
    const region = obj(value['read_region'], 'the actions kind read region');
    expect([Object.keys(fields)[0], Object.values(fields)], `the actions kind lays out a tag then a u32 and two i32s: ${show(fields)}`).toEqual(['tag', ['u32', 'u32', 'i32', 'i32']]);
    expect([region['bytes'], region['layout']], `the read region is 16 B laid out by the value fields' digest: ${show(region)}`).toEqual([16, sha256(JSON.stringify(fields))]);

    const lock = FIXTURES.find((f) => f.name === 'lock')!;
    const run = replay(lock, 60);
    expect(valuesAt(run.steps, 300, 'read'), 'the lock end reads as tag 4, cause 0 for Esc, at step 300').toEqual([TAG.lockEnd, 0, 0, 0]);
    expect(valuesAt(run.steps, 330, 'read'), "fire's release reads as tag 3 with fire's index by name at step 330").toEqual([TAG.release, FIRE, 0, 0]);
  }, TIMEOUT);

  it(`${C6}: a planted release stamped by frames gives another hash at 30 than at 120 and fails, naming the entry`, () => {
    const walk = FIXTURES.find((f) => f.name === 'walk')!;
    const runs = [replay(walk, 30, 'actions_release_by_frames'), replay(walk, 120, 'actions_release_by_frames')];
    caught(replayFailures(walk.name, runs), new RegExp(`at 30 the entry \\{control: moves, step \\d+, t \\d+, value \\{"release":${WALK}\\}`), 'actions_release_by_frames');
  }, TIMEOUT);
});
