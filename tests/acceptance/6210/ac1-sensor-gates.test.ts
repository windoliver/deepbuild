import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, WHEELBASE, ask, bakeRun, box, kartOf, none, obj, prebuild, rowText, rowsOf, show, steer, vehicleInputs,
  type JsonObject, type Row, type State,
} from '../251/helpers.ts';
import { OVAL_GATES, OVAL_START, R, trackWorld } from '../923/fixtures.ts';

prebuild();

const RATE = 120;
const STEPS = 11 * RATE;
const TURN_AT = 600;
const TURN = -(Math.atan(WHEELBASE / R) * 180) / Math.PI;
const TRACK: JsonObject[] = [steer(TURN_AT, TURN)];
const GATES = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
const HIGH = 3;
const REACH = 40;
const gateId = (g: string): string => `gate_${g}`;

function oval(gated: boolean): JsonObject {
  const w = trackWorld(OVAL_START);
  const shapes: JsonObject = { ...obj(w['shapes'], 'the oval world\'s shapes') };
  const bodies: JsonObject = { ...obj(w['bodies'], 'the oval world\'s bodies') };
  if (gated) {
    for (const g of GATES) {
      const b = OVAL_GATES[g]!;
      shapes[`${gateId(g)}_box`] = box([(b.max[0] - b.min[0]) / 2, HIGH / 2, (b.max[2] - b.min[2]) / 2]);
      bodies[gateId(g)] = {
        kind: 'static',
        shapes: [{ shape: `${gateId(g)}_box`, contact_material: 'ground', sensor: true }],
        pose: { pos: [(b.min[0] + b.max[0]) / 2, HIGH / 2, (b.min[2] + b.max[2]) / 2] },
      };
    }
  }
  return { ...w, inputs: vehicleInputs(), shapes, bodies };
}

interface Baked { plain: State[]; gated: State[]; rows: Row[] }
let baked: Baked | undefined;
function bakes(): Baked {
  if (baked) return baked;
  const [plain, gated] = ask([bakeRun(oval(false), STEPS, TRACK), bakeRun(oval(true), STEPS, TRACK)], undefined, 'the oval with and without sensor gates');
  baked = {
    plain: kartOf(plain!, STEPS + 1, 'the oval with no gates'),
    gated: kartOf(gated!, STEPS + 1, 'the oval with sensor gates down to the road'),
    rows: rowsOf(gated, 'the oval with sensor gates down to the road'),
  };
  return baked;
}

const inside = (s: State, g: string): boolean => {
  const b = OVAL_GATES[g]!;
  return s.pos[0] >= b.min[0] && s.pos[0] <= b.max[0] && s.pos[2] >= b.min[2] && s.pos[2] <= b.max[2];
};
function passage(path: State[], g: string): { first: number; last: number } | null {
  const steps = path.flatMap((s, k) => (inside(s, g) ? [k] : []));
  return steps.length ? { first: steps[0]!, last: steps[steps.length - 1]! } : null;
}
const highest = (path: State[]): number => Math.max(...path.map((s) => s.pos[1]));
const at = (s: State): string => `(${s.pos.map((v) => v.toFixed(3)).join(', ')})`;
const names = (r: Row, g: string): boolean => [r.a, r.b].includes('kart') && [r.a, r.b].includes(gateId(g));

function throughEveryGate(path: State[]): string[] {
  return GATES.flatMap((g) => {
    const p = passage(path, g);
    if (!p) return [`with no gates the kart's centre never passes over ${g}'s footprint, so this track doesn't drive through it`];
    return p.last + REACH < STEPS ? [] : [`with no gates the kart's centre is still over ${g}'s footprint at step ${p.last}, too late to leave it`];
  });
}

describe('#6210.4956997f a kart driven through sensor gates down to the road keeps its path, and each gate reports it', () => {
  it('#6210.4956997f with six sensor gates 3 m high down to the road the kart takes the no-gates path, equal step for step, over an 11 s bake, and each gate reports an occurrence', () => {
    const { plain, gated, rows } = bakes();
    none(throughEveryGate(plain), 'the no-gates path drives through every gate\'s footprint');
    expect(highest(plain), `with no gates the kart stays on the road: its highest centre ${highest(plain).toFixed(3)} m`).toBeLessThan(1);
    const differs = plain.findIndex((s, k) => s.pos.some((v, i) => !Object.is(v, gated[k]!.pos[i])) || s.rot.some((v, i) => !Object.is(v, gated[k]!.rot[i])));
    expect(differs, differs < 0 ? '' : `the path with sensor gates first differs from the no-gates path at step ${differs}: its centre at ${at(gated[differs]!)}, the no-gates centre at ${at(plain[differs]!)}; with gates the highest centre is ${highest(gated).toFixed(3)} m, with none ${highest(plain).toFixed(3)} m, and the kart ends at ${at(gated[STEPS]!)}, not ${at(plain[STEPS]!)}`).toBe(-1);
    none(GATES.flatMap((g) => (rows.some((r) => names(r, g) && r.kind === 'sensor_enter') ? [] : [`${gateId(g)} reports no sensor_enter naming the kart; its rows: ${show(rows.filter((r) => [r.a, r.b].includes(gateId(g))).map(rowText))}`])), 'each gate reports its occurrence');
  }, TIMEOUT);

  it('#6210.4956997f each sensor gate reports the chassis entering it once as it drives in and leaving it once as it drives out', () => {
    const { plain, rows } = bakes();
    none(throughEveryGate(plain), 'the no-gates path drives through every gate\'s footprint');
    const failures = GATES.flatMap((g) => {
      const p = passage(plain, g)!;
      const enter = rows.filter((r) => names(r, g) && r.kind === 'sensor_enter');
      const exit = rows.filter((r) => names(r, g) && r.kind === 'sensor_exit');
      const f: string[] = [];
      if (enter.length !== 1) f.push(`${gateId(g)} reports ${enter.length} sensor_enter rows naming the kart, not 1: ${show(enter.map(rowText))}`);
      if (exit.length !== 1) f.push(`${gateId(g)} reports ${exit.length} sensor_exit rows naming the kart, not 1: ${show(exit.map(rowText))}`);
      if (enter.length === 1 && (enter[0]!.step < p.first - REACH || enter[0]!.step > p.first + 1)) {
        f.push(`${gateId(g)}'s sensor_enter is at step ${enter[0]!.step}, but the no-gates path's centre first lies over the gate at step ${p.first}, so the chassis enters it between steps ${p.first - REACH} and ${p.first + 1}`);
      }
      if (exit.length === 1 && (exit[0]!.step < p.last || exit[0]!.step > p.last + REACH + 1)) {
        f.push(`${gateId(g)}'s sensor_exit is at step ${exit[0]!.step}, but the no-gates path's centre last lies over the gate at step ${p.last}, so the chassis leaves it between steps ${p.last} and ${p.last + REACH + 1}`);
      }
      return f;
    });
    none(failures, 'each gate reports the chassis entering and leaving it where the no-gates path drives through it');
  }, TIMEOUT);
});
