import { describe, expect, it } from 'vitest';
import { GROUND, HILLS, ROAD, SIDE_SLOPE, SKIN, hills } from './fixtures.ts';
import { AC, MM, Surface, TIMEOUT, arr, docId, meshOf, nearestOn, noFaults, none, outlineOf, presented, rowOf, rows, run, scenarioOf, show, told, useFolders, useShow, type Fault, type JsonObject, type Planted, type V3 } from './helpers.ts';

const bin = useShow();
const folder = useFolders();
const [MET, PLAIN] = [docId(21), docId(22)];
const SIDE = HILLS.size / HILLS.spacing + 1;
const ON_AN_EDGE = 0.005;

function heightsOf(reply: JsonObject): Float64Array {
  const out = new Float64Array(SIDE * SIDE).fill(NaN);
  for (const [x, y, z] of arr(rowOf(reply, GROUND)['positions'], 'the plate\'s samples') as unknown as V3[]) out[Math.round((z + HILLS.size / 2) / HILLS.spacing) * SIDE + Math.round((x + HILLS.size / 2) / HILLS.spacing)] = y;
  return out;
}
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

interface Read { under: Fault[]; outside: Fault[]; changed: string[]; cut: number; filled: number }
function samplesRead(planted?: Planted): Read {
  const replies = run(bin(), scenarioOf(folder(), [MET, PLAIN], [
    show(MET, hills(true)), show(PLAIN, hills(false)), rows(MET, [ROAD], ['positions', 'indices', 'parts']), rows(MET, [GROUND], ['positions']), rows(PLAIN, [GROUND], ['positions']),
  ], planted));
  presented(replies[0]!, 'the hills that meet the road');
  presented(replies[1]!, 'the hills as they were');
  const surface = new Surface(meshOf(rowOf(replies[2]!, ROAD)).tris);
  const outline = outlineOf(surface);
  const [met, plain] = [heightsOf(replies[3]!), heightsOf(replies[4]!)];
  const ends = outline.flat();
  const reach = (Math.max(...plain.reduce<[number, number]>((m, v) => [Math.max(m[0], v), Math.max(m[1], -v)], [0, 0])) + Math.max(...ends.map((p) => Math.abs(p[1])))) / SIDE_SLOPE;
  const [x0, x1, z0, z1] = [Math.min(...ends.map((p) => p[0])) - reach, Math.max(...ends.map((p) => p[0])) + reach, Math.min(...ends.map((p) => p[2])) - reach, Math.max(...ends.map((p) => p[2])) + reach];
  const out: Read = { under: [], outside: [], changed: [], cut: 0, filled: 0 };
  for (let k = 0; k < met.length; k++) {
    const [i, j] = [k % SIDE, Math.floor(k / SIDE)];
    const [x, z, y, old] = [i * HILLS.spacing - HILLS.size / 2, j * HILLS.spacing - HILLS.size / 2, met[k]!, plain[k]!];
    const name = `sample [${i}, ${j}] (x ${x}, z ${z})`;
    const near = x >= x0 && x <= x1 && z >= z0 && z <= z1 ? outline.map(([a, b]) => nearestOn(a, b, x, z)) : [];
    const d = near.reduce((m, e) => Math.min(m, e.d), Infinity);
    const top = near.length ? surface.top(x, z) : null;
    const faces = top === null ? [] : [[ON_AN_EDGE, 0], [-ON_AN_EDGE, 0], [0, ON_AN_EDGE], [0, -ON_AN_EDGE]].map(([dx, dz]) => surface.top(x + dx!, z + dz!)).filter((h): h is number => h !== null && Math.abs(h - top) > 0.01);
    const offRoad = Math.min(...[...(top === null ? [] : [top]), ...faces, ...(d <= ON_AN_EDGE ? near.filter((e) => e.d <= ON_AN_EDGE).map((e) => e.y) : [])].map((h) => Math.abs(y - (h - SKIN))));
    if (top !== null) {
      if (old > top) out.cut++; else out.filled++;
      if (!(offRoad <= MM) && d > ON_AN_EDGE) out.under.push(y > top ? { at: name, what: 'stands over the road', by: y - top } : { at: name, what: `stands off ${SKIN} m under the road`, by: y - (top - SKIN) });
      continue;
    }
    if (offRoad <= MM) continue;
    const edge = near.filter((e) => e.d <= d + MM).map((e) => e.y);
    const [lo, hi] = edge.length ? [Math.min(...edge), Math.max(...edge)] : [old, old];
    const [least, most] = edge.length ? [clamp(old, lo - d * SIDE_SLOPE, lo + d * SIDE_SLOPE), clamp(old, hi - d * SIDE_SLOPE, hi + d * SIDE_SLOPE)] : [old, old];
    if (!(y >= least - MM && y <= most + MM)) out.outside.push({ at: name, what: `${d.toFixed(3)} m from the footprint stands off the side slope's rule`, by: y < least ? y - least : y - most });
    const untouched = !edge.length || (old >= hi - d * SIDE_SLOPE + MM && old <= lo + d * SIDE_SLOPE - MM);
    if (untouched && !Object.is(y, old)) out.changed.push(`${name}: the side slope doesn't reach it, and it moved from ${old} to ${y}`);
  }
  return out;
}

describe(`${AC[2]} a plate of hills is cut and filled to meet the road it names, on a side slope, and nowhere else`, () => {
  it(`${AC[2]} every sample under the road lies 0.05 m under it, every sample beside it follows the 33° side slope between its old height and the road's edge, and every other sample is the plate's built without meets, bit for bit`, () => {
    const read = samplesRead();
    expect(Math.min(read.cut, read.filled), 'the hills stand over the road in places and under it in others').toBeGreaterThan(0);
    noFaults(read.under, 'every sample under the footprint lies 0.05 m under the road within 1 mm');
    noFaults(read.outside, 'every sample outside it takes the side slope\'s rule');
    none(read.changed, 'every sample the side slope doesn\'t reach keeps its height, bit for bit');
  }, TIMEOUT);

  it(`${AC[2]} the planted plate that ignores meets leaves samples above the road and fails, naming the first and how far over`, () => {
    const over = samplesRead('plate_ignores_meets').under.filter((f) => f.what === 'stands over the road');
    expect(over.length, 'samples stand above the road').toBeGreaterThan(0);
    expect(told(over[0]!)).toMatch(/^sample \[\d+, \d+\] \(x -?\d+, z -?\d+\): stands over the road \(\d+\.\d+ m\)$/);
  }, TIMEOUT);
});
