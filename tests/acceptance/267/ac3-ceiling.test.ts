import { describe, it } from 'vitest';
import {
  CEILING, G, TIMEOUT, ac, ceilingDoc, failsNaming, flicks, fmt, fmtV, none, particlesCall, passed, reading, run, spread, useBins, useDir, writeJson,
  type Planted, type Reading,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const NEAR = 1e-4;
const RISE = (CEILING.speed - Math.sqrt(CEILING.speed ** 2 - 2 * G * CEILING.underside)) / G;
const FLYING = 0.5;
const OVER = 2.5;
const EDGE = 1e-3;

function ceiling(planted?: Planted): Reading {
  const call = particlesCall({ doc: writeJson(dir(), 'ceiling.json', ceilingDoc('die')), t: [flicks(FLYING), flicks(OVER)] });
  const [reply] = run(bins.bin('deep-gpu'), dir(), [call], { backend: 'noop', ...(planted ? { planted } : {}) });
  return reading(passed(reply!, call, 'the ceiling'), 'drops', 'the ceiling');
}

function ceilingProblems(r: Reading): string[] {
  const out: string[] = [];
  if (r.particles.length !== CEILING.count) out.push(`the ceiling lists ${r.particles.length} particles born, not ${CEILING.count}`);
  let [rising, gone] = [0, 0];
  for (const p of r.particles) {
    const name = `particle row ${p.row} (born at ${fmt(p.born, 4)} s at ${fmtV(p.from, 3)})`;
    const first = p.hits[0];
    if (!first || first.plane !== null || Math.abs(first.t - p.born - RISE) > NEAR || Math.abs(first.at[1] - CEILING.underside) > NEAR) {
      out.push(`${name}: first lands ${first ? `${fmt(first.t - p.born, 6)} s after birth at ${fmtV(first.at, 6)}` : 'never'}, not ${fmt(RISE, 6)} s after birth on the ceiling's underside at y = ${CEILING.underside} m`);
    }
    if (p.rest !== null || Math.abs(p.ends - p.born - RISE) > NEAR) out.push(`${name}: ${p.rest ? 'rests' : 'stops being live'} ${fmt(p.ends - p.born, 6)} s after birth, and doesn't die ${fmt(RISE, 6)} s after birth`);
    const age = FLYING - p.born;
    const at = r.at[0]!.cpu[p.row] ?? null;
    if (age > EDGE && age < RISE - EDGE) {
      rising++;
      const y = CEILING.speed * age - 0.5 * G * age * age;
      if (at === null || Math.abs(at[1] - y) > NEAR) out.push(`${name}: ${fmt(age, 4)} s after birth is at ${fmtV(at, 6)}, not rising at y = ${fmt(y, 6)} m`);
    } else if (age > RISE + EDGE) {
      gone++;
      if (at !== null) out.push(`${name}: ${fmt(age, 4)} s after birth is still live at ${fmtV(at, 6)}, ${fmt(age - RISE, 4)} s after it met the ceiling`);
    }
    const late = r.at[1]!.cpu[p.row] ?? null;
    if (late !== null) out.push(`${name}: at ${OVER} s is still live at ${fmtV(late, 6)}`);
  }
  if (rising < 400 || gone < 400) out.push(`at ${FLYING} s the fixture holds ${rising} particles rising and ${gone} past the ceiling, too few to judge`);
  return out;
}

describe(`${ac(3)} particles thrown up die on a ceiling's underside through the up map`, () => {
  it(`${ac(3)} (die) particles born at y = 0 and thrown up at 6 m/s under 9.81 m/s² die at y = 1 m within 1e-4 m, (6 − √16.38) ÷ 9.81 s after birth within 1e-4 s`, () => {
    const r = ceiling();
    const deaths = r.particles.flatMap((p) => (p.hits[0] ? [{ after: p.ends - p.born, y: p.hits[0].at[1] }] : []));
    console.log(`${ac(3)}: ${deaths.length} of ${r.particles.length} particles die ${spread(deaths.map((l) => l.after))} s after birth (closed form ${fmt(RISE, 6)}) at y = ${spread(deaths.map((l) => l.y))} m (the underside, ${CEILING.underside})`);
    none(ceilingProblems(r), 'the droplets under the ceiling');
  }, TIMEOUT);

  it(`${ac(3)} (planted) an up map that keeps surfaces facing along its axis lands them on the ceiling's top and fails, naming a particle`, () => {
    failsNaming(ceilingProblems(ceiling('land_up_faces_along')), ['particle row'], 'the planted land_up_faces_along');
  }, TIMEOUT);
});
