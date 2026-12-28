import { describe, it } from 'vitest';
import {
  TIMEOUT, WALL, ac, failsNaming, flicks, fmt, fmtV, none, particlesCall, passed, reading, run, spread, useBins, useDir, wallDoc, writeJson,
  type Planted, type Reading,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const SETTLED = 2.5;
const NEAR = 1e-4;

function wall(planted?: Planted): Reading {
  const call = particlesCall({ doc: writeJson(dir(), 'wall.json', wallDoc()), t: [flicks(SETTLED)] });
  const [reply] = run(bins.bin('deep-gpu'), dir(), [call], { backend: 'noop', ...(planted ? { planted } : {}) });
  return reading(passed(reply!, call, 'the wall'), 'drops', 'the wall');
}

function wallProblems(r: Reading): string[] {
  const out: string[] = [];
  if (r.particles.length !== WALL.count) out.push(`the wall lists ${r.particles.length} particles born, not ${WALL.count}`);
  for (const p of r.particles) {
    const name = `particle row ${p.row} (born at ${fmt(p.born, 4)} s at ${fmtV(p.from, 3)})`;
    if (Math.abs(p.from[0]) > 1e-9 || Math.abs(p.from[1] - WALL.height) > 1e-9) out.push(`${name}: is not born at x = 0 and y = ${WALL.height} m`);
    if (Math.abs(p.velocity[0] - WALL.speed) > 1e-9 || Math.abs(p.velocity[1]) > 1e-9 || Math.abs(p.velocity[2]) > 1e-9) out.push(`${name}: launches at ${fmtV(p.velocity, 3)} m/s, not at ${WALL.speed} m/s along +x`);
    const first = p.hits[0];
    if (!first || first.plane !== null || Math.abs(first.t - p.born - WALL.after) > NEAR || Math.abs(first.at[0] - WALL.face) > NEAR) {
      out.push(`${name}: first lands ${first ? `${fmt(first.t - p.born, 6)} s after birth at ${fmtV(first.at, 6)}` : 'never'}, not ${WALL.after} s after birth on the wall's face at x = ${WALL.face} m`);
    }
    if (!p.rest || Math.abs(p.rest.t - p.born - WALL.after) > NEAR || Math.abs(p.rest.at[0] - WALL.face) > NEAR) {
      out.push(`${name}: rests ${p.rest ? `from ${fmt(p.rest.t - p.born, 6)} s after birth at ${fmtV(p.rest.at, 6)}` : 'nowhere'}, not from ${WALL.after} s after birth at x = ${WALL.face} m`);
    }
    const at = r.at[0]!.cpu[p.row] ?? null;
    if (at === null || Math.abs(at[0] - WALL.face) > NEAR || Math.abs(at[1] - p.from[1]) > NEAR || Math.abs(at[2] - p.from[2]) > NEAR) {
      out.push(`${name}: at ${SETTLED} s is at ${fmtV(at, 6)}, not at rest on the wall at (${WALL.face}, ${fmt(p.from[1], 3)}, ${fmt(p.from[2], 3)})`);
    }
  }
  return out;
}

describe(`${ac(1)} particles land on a wall's face through the +x map`, () => {
  it(`${ac(1)} (rest) 4,096 particles born at x = 0 and y = 1 m at 5 m/s along +x rest on the 3 m wall at x = 2 m within 1e-4 m, 0.4 s after birth within 1e-4 s`, () => {
    const r = wall();
    const landings = r.particles.flatMap((p) => (p.hits[0] ? [{ after: p.hits[0].t - p.born, x: p.hits[0].at[0] }] : []));
    console.log(`${ac(1)}: ${landings.length} of ${r.particles.length} particles land ${spread(landings.map((l) => l.after))} s after birth (closed form ${WALL.after}) at x = ${spread(landings.map((l) => l.x))} m (the wall's face, ${WALL.face})`);
    none(wallProblems(r), 'the droplets on the wall');
  }, TIMEOUT);

  it(`${ac(1)} (planted) a landing with the down map alone passes them through the wall and fails, naming a particle`, () => {
    failsNaming(wallProblems(wall('land_down_map_only')), ['particle row'], 'the planted land_down_map_only');
  }, TIMEOUT);
});
