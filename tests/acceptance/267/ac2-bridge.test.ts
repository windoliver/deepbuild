import { describe, it } from 'vitest';
import {
  BRIDGE, G, TIMEOUT, ac, bridgeDoc, failsNaming, flicks, fmt, fmtV, none, particlesCall, passed, reading, run, spread, useBins, useDir, writeJson,
  type Checked, type Planted, type Reading,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const SETTLED = 2.5;
const NEAR = 1e-4;
const TO_FLOOR = Math.sqrt((2 * BRIDGE.born) / G);
const TO_TOP = Math.sqrt((2 * (BRIDGE.over - BRIDGE.top)) / G);
let right: Checked | null = null;

function bridge(planted?: Planted): Checked {
  const call = particlesCall({ doc: writeJson(dir(), 'bridge.json', bridgeDoc()), t: [flicks(SETTLED)] });
  const [reply] = run(bins.bin('deep-gpu'), dir(), [call], { backend: 'noop', ...(planted ? { planted } : {}) });
  return passed(reply!, call, 'the bridge');
}
const rightBridge = (): Checked => (right ??= bridge());

function restProblems(r: Reading, count: number, y: number, after: number, where: string): string[] {
  const out: string[] = [];
  if (r.particles.length !== count) out.push(`${r.id} lists ${r.particles.length} particles born, not ${count}`);
  for (const p of r.particles) {
    const name = `particle row ${p.row} of ${r.id} (born at ${fmt(p.born, 4)} s at ${fmtV(p.from, 3)})`;
    const first = p.hits[0];
    if (!first || first.plane !== null || Math.abs(first.t - p.born - after) > NEAR || Math.abs(first.at[1] - y) > NEAR) {
      out.push(`${name}: first lands ${first ? `${fmt(first.t - p.born, 6)} s after birth at ${fmtV(first.at, 6)}` : 'never'}, not ${fmt(after, 6)} s after birth on ${where} at y = ${y} m`);
    }
    const at = r.at[0]!.cpu[p.row] ?? null;
    if (at === null || Math.abs(at[1] - y) > NEAR || Math.abs(at[0] - p.from[0]) > NEAR || Math.abs(at[2] - p.from[2]) > NEAR) {
      out.push(`${name}: at ${SETTLED} s is at ${fmtV(at, 6)}, not at rest on ${where} at y = ${y} m under its birth point`);
    }
  }
  return out;
}
function landings(r: Reading, after: number, y: number): string {
  const first = r.particles.flatMap((p) => (p.hits[0] ? [{ after: p.hits[0].t - p.born, y: p.hits[0].at[1] }] : []));
  return `${first.length} of ${r.particles.length} particles of ${r.id} land ${spread(first.map((l) => l.after))} s after birth (closed form ${fmt(after, 6)}) at y = ${spread(first.map((l) => l.y))} m (${y})`;
}
const underProblems = (c: Checked): string[] => restProblems(reading(c, 'under', 'the bridge'), BRIDGE.count, 0, TO_FLOOR, 'the floor under the bridge');
const overProblems = (c: Checked): string[] => restProblems(reading(c, 'over', 'the bridge'), BRIDGE.overCount, BRIDGE.top, TO_TOP, 'the bridge\'s top');

describe(`${ac(2)} particles land on the floor under a bridge through the down map's second layer`, () => {
  it(`${ac(2)} (floor) particles born at y = 1.5 m under the bridge, falling under 9.81 m/s² with layers: 2, rest at y = 0 within 1e-4 m, √(3 ÷ 9.81) s after birth within 1e-4 s`, () => {
    console.log(`${ac(2)}: ${landings(reading(rightBridge(), 'under', 'the bridge'), TO_FLOOR, 0)}`);
    none(underProblems(rightBridge()), 'the droplets under the bridge');
  }, TIMEOUT);

  it(`${ac(2)} (top) the same down map keeps the bridge's top: particles born at y = 3 m over it rest at y = 2 m, √(2 ÷ 9.81) s after birth`, () => {
    console.log(`${ac(2)}: ${landings(reading(rightBridge(), 'over', 'the bridge'), TO_TOP, BRIDGE.top)}`);
    none(overProblems(rightBridge()), 'the droplets over the bridge');
  }, TIMEOUT);

  it(`${ac(2)} (planted, one layer) a map of one layer leaves the floor out and fails, naming a particle`, () => {
    failsNaming(underProblems(bridge('land_one_layer')), ['particle row'], 'the planted land_one_layer');
  }, TIMEOUT);

  it(`${ac(2)} (planted, any facing) a map that keeps the first two surfaces whatever their facing, the bridge's top and underside, leaves the floor out and fails, naming a particle`, () => {
    failsNaming(underProblems(bridge('land_layers_any_facing')), ['particle row'], 'the planted land_layers_any_facing');
  }, TIMEOUT);
});
