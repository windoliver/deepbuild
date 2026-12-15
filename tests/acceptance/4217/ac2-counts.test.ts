import { describe, expect, it } from 'vitest';
import { DOC as DOC535, at, evalCall, framesCall, putEvidence, runShow as run535, scenario as scenario535, showCall, type Planted as Planted535 } from '../535/helpers.ts';
import { DOOR_STEP, ONE_CELL_STEP, doorProgram, layerProgram, poolProgram } from '../535/programs.ts';
import { doorAtlas, doorDoc, doorRefDoc, layerAtlas, layerDoc, poolAtlas, poolDoc } from '../535/fixtures.ts';
import { ARRANGEMENT, DOC as DOC1732, frames as frames1732, roomDoc, runShow as run1732, scenario as scenario1732, show as show1732, type Planted as Planted1732 } from '../1732/helpers.ts';
import { AC, TIMEOUT, arr, canon, isObject, obj, shown, useBins, useDirs, type JsonObject, type JsonValue } from './helpers.ts';

const bins = useBins(true);
const dir = useDirs();

interface Case { suite: '#535' | '#1732'; name: string; run: (bin: string, ev: string) => { calls: JsonObject[]; replies: JsonObject[] } }

const via535 = (name: string, docs: string[], make: (ev: string) => JsonObject[], planted?: Planted535): Case => ({
  suite: '#535', name,
  run: (bin, ev) => {
    const calls = make(ev);
    return { calls, replies: run535(bin, scenario535(ev, docs, calls, planted ? { planted } : {}), `#535 ${name}`) };
  },
});
const via1732 = (name: string, planted?: Planted1732): Case => ({
  suite: '#1732', name,
  run: (bin, ev) => {
    const calls = [show1732(DOC1732.a, roomDoc({ fan: true })), frames1732(DOC1732.a, 10)];
    return { calls, replies: run1732(bin, scenario1732(ev, [DOC1732.a], calls, planted)) };
  },
});

const L = DOC535(1);
const door = { play: DOC535(1), seek: DOC535(2), ref7: DOC535(3), ref8: DOC535(4) };
const doorCalls = (ev: string, play: boolean): JsonObject[] => {
  const program = doorProgram();
  putEvidence(ev, program.bytes);
  const atlas = putEvidence(ev, doorAtlas());
  const d = doorDoc(program, atlas);
  return [
    showCall(door.ref7, doorRefDoc(atlas, DOOR_STEP - 1)), showCall(door.ref8, doorRefDoc(atlas, DOOR_STEP)), showCall(door.seek, d),
    evalCall(door.ref7, 0), evalCall(door.ref8, 0), evalCall(door.seek, at(180)), evalCall(door.seek, at(60)),
    framesCall(door.seek, 121, { from: '60f', pixels: true }),
    ...(play ? [showCall(door.play, d), framesCall(door.play, 181, { pixels: true })] : []),
  ];
};
const recorded = [DOC535(1), DOC535(2), DOC535(3)];

const CASES: Case[] = [
  via535('AC1 the 96 × 96 layer, frames 0 to 30', [L], (ev) => {
    const p = layerProgram();
    putEvidence(ev, p.bytes);
    return [showCall(L, layerDoc(p, putEvidence(ev, layerAtlas()))), framesCall(L, ONE_CELL_STEP + 1)];
  }),
  via535('AC4 the door, seeked and played', Object.values(door), (ev) => doorCalls(ev, true)),
  via535('AC4 the door, seeked, under the planted keeps_rows_across_seek', Object.values(door), (ev) => doorCalls(ev, false), 'keeps_rows_across_seek'),
  via535('AC7 the check run\'s recording of the door', recorded, (ev) => {
    const [l, p, d] = recorded as [string, string, string];
    const layerP = layerProgram(); putEvidence(ev, layerP.bytes);
    const poolP = poolProgram(); putEvidence(ev, poolP.bytes);
    const doorP = doorProgram(); putEvidence(ev, doorP.bytes);
    return [
      showCall(l, layerDoc(layerP, putEvidence(ev, layerAtlas()))), evalCall(l, at(ONE_CELL_STEP - 1)), evalCall(l, at(ONE_CELL_STEP)),
      showCall(p, poolDoc(poolP, putEvidence(ev, poolAtlas()))), evalCall(p, 0),
      showCall(d, doorDoc(doorP, putEvidence(ev, doorAtlas()))), framesCall(d, 21, { from: `${DOOR_STEP - 10}f`, pixels: true }),
    ];
  }),
  via1732('AC4 the room with a turning fan, ten frames'),
  via1732('AC4 the room with a turning fan, ten frames, under the planted arrange_solves_per_frame', 'arrange_solves_per_frame'),
];

const withoutReading = (remaps: JsonValue | undefined): JsonValue =>
  Array.isArray(remaps) ? remaps.map((r) => (isObject(r) ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'ms')) : r)) as JsonValue : (remaps ?? null);

interface Counted { where: string; remaps: JsonValue; solves: JsonValue }
function counted(c: Case, bin: string, ev: string): Counted[] {
  const { calls, replies } = c.run(bin, ev);
  const out: Counted[] = [];
  calls.forEach((call, i) => {
    if (call['call'] !== 'frames') return;
    const list = arr(replies[i]!['frames'], `${c.suite} ${c.name}: call ${i}'s frames (${shown(replies[i], 600)})`);
    list.forEach((f, k) => {
      const o = obj(f, `${c.suite} ${c.name}: call ${i}, frame ${k}`);
      out.push({ where: `${c.suite} ${c.name}: call ${i} (frames of ${String(call['doc'])}), frame ${k} (t ${String(o['t'])})`, remaps: withoutReading(o['remaps']), solves: o['solves'] ?? null });
    });
  });
  return out;
}

function differences(base: Counted[], change: Counted[]): string[] {
  const out: string[] = [];
  if (base.length !== change.length) out.push(`the merge base answers ${base.length} frames and the change ${change.length}`);
  base.forEach((b, k) => {
    const c = change[k];
    if (!c) return;
    if (canon(b.remaps) !== canon(c.remaps)) out.push(`${b.where}: remaps ${canon(c.remaps)} on the change, ${canon(b.remaps)} on the merge base`);
    if (canon(b.solves) !== canon(c.solves)) out.push(`${b.where}: solves ${canon(c.solves)} on the change, ${canon(b.solves)} on the merge base`);
  });
  return out;
}

describe(`${AC[2]} every frame's remaps and solves over #535's and #1732's suites equal the merge base's`, () => {
  for (const c of CASES) {
    it(`${AC[2]} ${c.suite} ${c.name}: every frame's remaps and solves equal the merge base's`, () => {
      const base = counted(c, bins.base(), dir());
      const change = counted(c, bins.change(), dir());
      expect(base.length, `${c.suite} ${c.name}: frames are counted`).toBeGreaterThan(0);
      if (c.suite === '#535') expect(base.some((f) => Array.isArray(f.remaps) && f.remaps.some((r) => isObject(r) && typeof r['rows'] === 'number' && r['rows'] > 0)), `${c.suite} ${c.name}: the merge base remaps rows in some frame, so the comparison reads remaps`).toBe(true);
      if (c.suite === '#1732') expect(base.every((f) => isObject(f.solves) && ARRANGEMENT in f.solves), `${c.suite} ${c.name}: every frame of the merge base counts the solves of ${ARRANGEMENT}`).toBe(true);
      const diff = differences(base, change);
      expect(diff, `${c.suite} ${c.name} against the merge base ${bins.baseCommit().slice(0, 9)}:\n  ${diff.slice(0, 20).join('\n  ')}`).toEqual([]);
    }, TIMEOUT);
  }
});
