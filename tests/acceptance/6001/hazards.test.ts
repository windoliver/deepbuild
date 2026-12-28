import { describe, expect, it } from 'vitest';
import {
  BEAM, BOXES, BUDGET, CLEAR_S, ENTER_BY_S, FULL, GUARD, HERO, HP, LEDGE, LIVE, PLANTS, PLANT_RUNS, POS, REACH_S, RUNS, SEED, SPARE, UNHURT, UNPUBLISHED, WITHIN_S,
  beamLevel, crusherLevel, entriesOf, guardLevel, hazardInput, neverOffLevel, sideIface, spanSteps, spareLevel, type Level, type Put,
} from './fixtures.ts';
import { moverAt } from './programs.ts';
import {
  TIMEOUT, canon, copiesOf, driveBin, firstDiffering, keep, lockPlay, logicBin, ownPlay, playLevel, playtestSpec, positions, prebuild, refusedBeforeAnyRun,
  runCheck, shown, stage, stepsIn, stuckRun, valuesAt, word, type Obj, type Played,
} from './stage.ts';

prebuild(() => { logicBin(); driveBin('debug'); });

const all = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const boxOf = (l: Level) => (k: number) => moverAt(l.movers[0]!, k).box;
const liveAt = (l: Level, k: number): boolean => moverAt(l.movers[0]!, k).live;
const NOW: Record<string, Put[]> = { crusher: [{ step: 1, stick: [FULL, 0] }], guard: [{ step: 1, stick: [FULL, 0] }, { step: 57, jump: true }] };

function unhurtEveryRun(p: Played, what: string): void {
  expect([p.r.outcome, p.r.testsRun, p.r.failures.map((f) => f.message)], `${what}: the playtest passes ${RUNS} runs, its band unhurt [1, 1] holding: ${shown(p.r)}`).toEqual(['passed', RUNS, []]);
  expect(p.runs.map((x) => x.i), `${what}: the replica played ${RUNS} runs of the jumper`).toEqual(all(RUNS));
  for (const x of p.runs) {
    const xy = positions(x.run);
    const hp = valuesAt(x.run, HP);
    expect([xy.length, hp.length > 0 && hp.every((v) => v >= 1)], `${what} run ${x.i}: its unit's hp stays 1 at every step`).toEqual([spanSteps(p.level), true]);
    expect(valuesAt(x.run, `${HERO}.past`).some((v) => v >= 1), `${what} run ${x.i}: its unit reaches past`).toBe(true);
    expect(stepsIn(xy, boxOf(p.level)).filter((k) => liveAt(p.level, k)), `${what} run ${x.i}: its unit is never inside the hazard while it is live`).toEqual([]);
  }
}

describe('#6001.570910cd the jumper times a switching beam', () => {
  it('#6001.570910cd the jumper crosses a 2 m beam, off for 1.0 s and live for 1.0 s in turn from step 0, unhurt in 20 of 20 runs at 60 Hz and at 120 Hz (share unhurt [1, 1]), entering it each time inside the first 0.58 s of an off span', async () => {
    const s = await stage();
    for (const rate of [60, 120]) {
      const l = beamLevel(rate);
      expect([BEAM.x1 - BEAM.x0, all(4 * rate).filter((k) => liveAt(l, k)).length / rate, liveAt(l, 0), liveAt(l, rate)], `${l.name}: the beam is 2 m across, live 2.0 s of every 4.0 s, off at step 0 and live from 1.0 s`).toEqual([2, 2, false, true]);
      const p = await playLevel(s, l);
      unhurtEveryRun(p, l.name);
      for (const x of p.runs) {
        const inside = stepsIn(positions(x.run), () => BEAM);
        const enter = inside[0]!;
        const into = (enter % (2 * rate)) / rate;
        expect([inside.length > 0, into < 1, into < ENTER_BY_S], `${l.name} run ${x.i}: its unit enters the beam at step ${enter}, ${into} s into an off span, inside its first ${ENTER_BY_S} s`).toEqual([true, true, true]);
        expect((inside.at(-1)! - enter + 1) / rate, `${l.name} run ${x.i}: its unit clears the beam in ${CLEAR_S.toFixed(2)} s at its run speed`).toBeLessThanOrEqual(CLEAR_S + 1 / rate);
      }
    }
  }, TIMEOUT);

  it('#6001.570910cd planted jumper-ignores-hazards: a jumper that routes as if the beam were absent reaches it at 1.2 s, while it is live, and fails the band, naming the jumper, the goal and the share', async () => {
    const s = await stage();
    for (const rate of [60, 120]) {
      const l = beamLevel(rate);
      const reach = Math.round(REACH_S * rate);
      const own = await ownPlay(s, keep(l), { seed: SEED, span: { steps: spanSteps(l) }, track: entriesOf([{ step: 1, stick: [FULL, 0] }], rate, 'you'), values: [POS, HP], frames: [] });
      expect([stepsIn(positions(own), () => BEAM)[0], liveAt(l, reach), valuesAt(own, HP).findIndex((v) => v < 1)], `${l.name}, this suite's own play of a run from step 1 with no wait: its unit reaches the beam at step ${reach} (1.2 s), where it is live, and its hp falls there`).toEqual([reach, true, reach]);
    }
    const p = await stage(PLANTS.absent);
    for (const rate of [60, 120]) {
      const l = beamLevel(rate);
      const { r, runs } = await playLevel(p, l, { runs: PLANT_RUNS });
      expect(runs.map((x) => x.i), `${l.name}: the planted jumper played ${PLANT_RUNS} runs: ${shown(r)}`).toEqual(all(PLANT_RUNS));
      for (const x of runs) {
        const enter = stepsIn(positions(x.run), () => BEAM)[0];
        expect(enter !== undefined && Math.abs(enter / rate - REACH_S) <= 1 / rate && liveAt(l, enter), `${l.name} run ${x.i}: the planted jumper's unit reaches the beam at 1.2 s, while it is live (step ${enter})`).toBe(true);
      }
      const band = r.failures.find((f) => f.message.startsWith('playtest.band'));
      expect(band, `${l.name}: the planted jumper fails playtest.band: ${shown(r)}`).toBeDefined();
      expect([word('jumper').test(band!.message), word(UNHURT).test(band!.message), word('share').test(band!.message)], `${l.name}: the band's failure names the jumper, the goal ${UNHURT} and the share: ${band!.message}`).toEqual([true, true, true]);
    }
  }, TIMEOUT);
});

describe('#6001.0073c9d2 the jumper times a crusher and a guard', () => {
  it('#6001.0073c9d2 a crusher that falls for 0.5 s every 2.0 s over a 1 m tunnel, and a guard that walks a 4 m ledge back and forth at 1.5 m/s, are each passed unhurt in 20 of 20 runs', async () => {
    const s = await stage();
    const crusher = crusherLevel(60);
    const guard = guardLevel(60);
    const down = all(2 * crusher.rate).filter((k) => boxOf(crusher)(k).y0 === 0);
    expect([down.length / crusher.rate, boxOf(crusher)(down[0]!).y1 - boxOf(crusher)(down[0]!).y0], 'the crusher fills the 1 m tunnel for 0.5 s of every 2.0 s').toEqual([0.5, 1]);
    const xs = all(2 * guard.rate * 3).map((k) => (boxOf(guard)(k).x0 + boxOf(guard)(k).x1) / 2);
    const speeds = xs.slice(1).map((x, k) => Math.abs(x - xs[k]!) * guard.rate);
    expect([Math.min(...xs) - GUARD.w / 2 >= LEDGE.x0 - 1e-9, Math.max(...xs) + GUARD.w / 2 <= LEDGE.x1 + 1e-9, speeds.every((v) => Math.abs(v - GUARD.speed) < 1e-6)], 'the guard walks the 4 m ledge end to end at 1.5 m/s').toEqual([true, true, true]);
    for (const l of [crusher, guard]) unhurtEveryRun(await playLevel(s, l), l.name);
  }, TIMEOUT);

  it('#6001.0073c9d2 planted jumper-starts-now: a jumper that tries only a start of now meets the crusher or the guard and fails, naming the run and the step its hp fell', async () => {
    const s = await stage();
    const levels: [Level, Put[]][] = [[crusherLevel(60), NOW['crusher']!], [guardLevel(60), NOW['guard']!]];
    for (const [l, puts] of levels) {
      const own = positions(await ownPlay(s, keep(l), { seed: SEED, span: { steps: spanSteps(l) }, track: entriesOf(puts, l.rate, 'you'), values: [POS, HP], frames: [] }));
      expect(stepsIn(own, boxOf(l)).length, `${l.name}, this suite's own play of a start of now: its unit meets the hazard`).toBeGreaterThan(0);
    }
    const p = await stage(PLANTS.now);
    for (const [l] of levels) {
      const { r, runs } = await playLevel(p, l, { runs: PLANT_RUNS });
      expect([r.outcome, runs.map((x) => x.i)], `${l.name}: the planted jumper played ${PLANT_RUNS} runs and fails: ${shown(r)}`).toEqual(['failed', all(PLANT_RUNS)]);
      for (const x of runs) {
        const fell = valuesAt(x.run, HP).findIndex((v) => v < 1);
        expect(fell >= 0 && stepsIn(positions(x.run), boxOf(l)).includes(fell), `${l.name} run ${x.i}: its unit's hp falls inside the hazard (step ${fell})`).toBe(true);
        const named = r.failures.filter((f) => word(`run ${x.i}`).test(`${f.test} ${f.message}`) && word(`step ${fell}`).test(f.message));
        expect(named.length, `${l.name} run ${x.i}: a failure names the run and step ${fell}, where its hp fell: ${shown(r)}`).toBeGreaterThan(0);
      }
    }
  }, TIMEOUT);
});

describe('#6001.8045562c a beam that is never off leaves the jumper stuck short of it', () => {
  it('#6001.8045562c a planted level whose beam is never off ends every run stuck, naming the step its unit last moved, and no run\'s unit enters the beam', async () => {
    const s = await stage();
    const l = neverOffLevel(60);
    expect(all(4 * l.rate).every((k) => liveAt(l, k)), 'the planted level\'s beam is live at every step').toBe(true);
    const { r, runs } = await playLevel(s, l, { band: false });
    expect([r.outcome, r.testsRun, runs.map((x) => x.i)], `the playtest counts ${RUNS} runs of the jumper and fails: ${shown(r)}`).toEqual(['failed', RUNS, all(RUNS)]);
    for (const x of runs) {
      const xy = positions(x.run);
      expect(stepsIn(xy, () => BEAM), `run ${x.i}: its unit never enters the beam`).toEqual([]);
      const stuck = stuckRun(xy, l.rate, WITHIN_S);
      expect(stuck, `run ${x.i}: its unit moves less than 1 m over ${WITHIN_S} s`).toBeDefined();
      const f = r.failures.find((y) => y.test === `bot 0 run ${x.i}` && y.message.startsWith('playtest.stuck'));
      expect(f, `run ${x.i} fails playtest.stuck: ${shown(r)}`).toBeDefined();
      expect(word(`step ${stuck!.from}`).test(f!.message), `run ${x.i}'s failure names step ${stuck!.from}, where its unit last moved: ${f!.message}`).toBe(true);
    }
  }, TIMEOUT);

  it('#6001.8045562c planted jumper-ignores-hazards: on the never-off level a jumper that routes as if the beam were absent walks its unit into the beam', async () => {
    const p = await stage(PLANTS.absent);
    const { r, runs } = await playLevel(p, neverOffLevel(60), { band: false, runs: PLANT_RUNS });
    expect(runs.map((x) => x.i), `the planted jumper played ${PLANT_RUNS} runs: ${shown(r)}`).toEqual(all(PLANT_RUNS));
    expect(runs.map((x) => stepsIn(positions(x.run), () => BEAM).length > 0), 'every planted run\'s unit enters the beam').toEqual(runs.map(() => true));
  }, TIMEOUT);
});

describe('#6001.02ec13d2 copies are dropped and budgeted', () => {
  it('#6001.02ec13d2 each run on the beam at 60 and 120 Hz, the crusher, the guard and the never-off beam replays without its bot to the same full-state hashes at every checkpoint, and no link takes more than 400 copies', async () => {
    const s = await stage();
    const plays: [Level, { band?: boolean }][] = [[beamLevel(60), {}], [beamLevel(120), {}], [crusherLevel(60), {}], [guardLevel(60), {}], [neverOffLevel(60), { band: false }]];
    for (const [l, o] of plays) {
      const { r, runs } = await playLevel(s, l, o);
      expect([runs.map((x) => x.i), r.failures.filter((f) => f.message.startsWith('playtest.replay')).map((f) => f.message)], `${l.name}: ${RUNS} runs, no replay differs: ${shown(r)}`).toEqual([all(RUNS), []]);
      for (const x of runs) {
        expect(x.replay, `${l.name} run ${x.i} is played again from its track with no bot`).toBeDefined();
        const ours = (x.run['checkpoints'] as Obj[] | undefined) ?? [];
        expect(ours.length, `${l.name} run ${x.i} records checkpoints`).toBeGreaterThan(0);
        expect([canon(x.replay!['checkpoints']), x.replay!['final']], `${l.name} run ${x.i}: its replay reaches the same full-state hash at every checkpoint and at the end`).toEqual([canon(ours), x.run['final']]);
        const copies = copiesOf(x.run);
        expect(copies, `${l.name} run ${x.i}: the replica's play answers the jumper's copies, a link at a time (copies: [{from, to, step, copies}])`).toBeDefined();
        expect(copies!.filter((c) => !(c.copies >= 0 && c.copies <= BUDGET)), `${l.name} run ${x.i}: no link takes more than ${BUDGET} copies`).toEqual([]);
        expect(copies!.some((c) => c.copies >= 1), `${l.name} run ${x.i}: the jumper played copies before the link the hazard lies near: ${canon(copies)}`).toBe(true);
      }
    }
  }, TIMEOUT);

  it('#6001.02ec13d2 planted jumper-keeps-copy: a jumper that keeps a copy\'s state fails playtest.replay, naming the run and the first step that differs', async () => {
    const p = await stage(PLANTS.keeps);
    const { r, runs } = await playLevel(p, beamLevel(60), { runs: PLANT_RUNS });
    const differing = runs.flatMap((x) => {
      const k = x.replay ? firstDiffering(x.run, x.replay) : undefined;
      return k === undefined ? [] : [{ i: x.i, k }];
    });
    expect(differing.length, `a planted run's replay differs from it: ${shown(r)}`).toBeGreaterThan(0);
    for (const { i, k } of differing) {
      const f = r.failures.find((y) => y.message.startsWith('playtest.replay') && word(`run ${i}`).test(`${y.test} ${y.message}`));
      expect(f, `run ${i} fails playtest.replay: ${shown(r)}`).toBeDefined();
      expect(word(`step ${k}`).test(f!.message), `run ${i}'s failure names step ${k}, the first that differs: ${f!.message}`).toBe(true);
    }
  }, TIMEOUT);

  it('#6001.02ec13d2 planted jumper-ignores-budget: a jumper that ignores the budget fails, naming the link and the count', async () => {
    const p = await stage(PLANTS.budget);
    const { r, runs } = await playLevel(p, neverOffLevel(120), { band: false, runs: PLANT_RUNS });
    const over = runs.flatMap((x) => (copiesOf(x.run) ?? []).filter((c) => c.copies > BUDGET));
    expect(over.length, `a planted run plays more than ${BUDGET} copies for a link: ${canon(runs.map((x) => copiesOf(x.run) ?? null))}`).toBeGreaterThan(0);
    expect(r.outcome, `the playtest doesn't pass: ${shown(r)}`).not.toBe('passed');
    const named = r.failures.filter((f) => over.some((c) => f.message.includes(`span ${c.from} to span ${c.to}`) && word(`${c.copies} copies`).test(f.message)));
    expect(named.length, `a failure names the link (span <from> to span <to>) and its count of copies, one of ${canon(over)}: ${shown(r)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});

describe('#6001.95251880 a side form whose hazards the piece does not publish is refused', () => {
  const refused = async (l: Level, hazards: Obj, what: string): Promise<string> => {
    const s = await stage();
    const at = keep(l);
    const play = await lockPlay(sideIface(l, hazards) as Obj);
    const from = s.pool.log.length;
    const r = await runCheck(s.hub, playtestSpec(hazardInput(at, l, play) as Obj));
    refusedBeforeAnyRun(r, s, from, what);
    const f = r.failures.find((x) => x.message.startsWith('play.missing'));
    expect(f, `${what} fails play.missing: ${shown(r)}`).toBeDefined();
    return f!.message;
  };

  it('#6001.95251880 a side interface whose hazards.boxes names an array its logic doesn\'t publish fails play.missing before any run, naming the name', async () => {
    const message = await refused(beamLevel(60), { boxes: UNPUBLISHED, live: LIVE }, `hazards.boxes ${UNPUBLISHED}, which the piece doesn't publish`);
    expect(word(UNPUBLISHED).test(message), `the refusal names ${UNPUBLISHED}: ${message}`).toBe(true);
  }, TIMEOUT);

  it('#6001.95251880 a side interface whose boxes and live counts differ fails play.missing before any run, naming the name', async () => {
    const message = await refused(spareLevel(60), { boxes: BOXES, live: SPARE }, `hazards.boxes ${BOXES} (1 hazard) with hazards.live ${SPARE} (2)`);
    expect(word(SPARE).test(message) || word(BOXES).test(message), `the refusal names ${SPARE} or ${BOXES}: ${message}`).toBe(true);
  }, TIMEOUT);
});
