import { describe, expect, it } from 'vitest';
import { FORM, LEVEL, RATES, RUN } from './fixtures.ts';
import { AC, TIMEOUT, bakedRun, logicBin, none, onHost, prebuild, sideBake, sidePiece, some, within, word, type Run } from './helpers.ts';
import { judgeJumped, judgeNoJump, probeOf, type Probe } from './judges.ts';
import type { Controller } from './programs.ts';
import { jumpSteps, playSide, rose, windowSteps, type Fault, type Put } from './rules.ts';
import { failureOf, keepSide, measuresOf, played, runFeel, shown, stage } from './stage.ts';

prebuild(() => { logicBin(); });

const SECONDS = 4;
interface Windows { rate: number; steps: number; coyote: number; buffer: number; probe: Probe }
const ruleRun = (rate: number, puts: readonly Put[], fault: Fault = 'none'): Run => playSide(LEVEL, FORM, rate, SECONDS * rate, [...puts], fault);
function windowsAt(rate: number, fault: Fault = 'none'): Windows {
  const base = ruleRun(rate, [RUN], fault);
  return { rate, steps: SECONDS * rate, coyote: windowSteps(FORM.feel.coyote, rate), buffer: windowSteps(FORM.feel.buffer, rate), probe: probeOf(base.x, base.y, rate, LEVEL.start[0], FORM.run) };
}
const press = (step: number): Put => ({ step, jump: true });
interface Case { name: string; puts: Put[]; judge: (y: readonly number[]) => string[] }
function casesAt(w: Windows, second: boolean): Case[] {
  const { fall: g, landing: l } = w.probe;
  const cases: Case[] = [
    { name: 'no press', puts: [RUN], judge: (y) => judgeNoJump(y, 'with no press') },
    { name: `a jump entry ${w.coyote} steps after the last grounded step`, puts: [RUN, press(g + w.coyote)], judge: (y) => judgeJumped(y, g + w.coyote, `a jump entry stamped at step ${g + w.coyote}, ${w.coyote} steps after the last grounded step ${g}`) },
    { name: `a jump entry ${w.coyote + 1} steps after the last grounded step`, puts: [RUN, press(g + w.coyote + 1)], judge: (y) => judgeNoJump(y, `a jump entry stamped at step ${g + w.coyote + 1}, ${w.coyote + 1} steps after the last grounded step ${g}`) },
    { name: `a press ${w.buffer} steps before landing`, puts: [RUN, press(l - w.buffer)], judge: (y) => judgeJumped(y, l, `a press at step ${l - w.buffer}, ${w.buffer} steps before the landing step ${l}`) },
    { name: `a press ${w.buffer + 1} steps before landing`, puts: [RUN, press(l - w.buffer - 1)], judge: (y) => judgeNoJump(y, `a press at step ${l - w.buffer - 1}, ${w.buffer + 1} steps before the landing step ${l}`) },
  ];
  if (second) cases.push({ name: 'a second press 2 steps after a coyote jump', puts: [RUN, press(g + w.coyote), press(g + w.coyote + 2)], judge: (y) => judgeJumped(y, g + w.coyote, `a coyote jump at step ${g + w.coyote} and a second press 2 steps after`) });
  return cases;
}
function ruled(rate: number, coyote: number, buffer: number): Windows {
  const w = windowsAt(rate);
  expect([w.coyote, w.buffer], `round(0.12 s × ${rate}) and round(0.10 s × ${rate})`).toEqual([coyote, buffer]);
  expect(w.probe.landing - w.probe.fall, 'the drop off the start ledge lasts longer than the two windows and 2 steps').toBeGreaterThan(w.coyote + w.buffer + 2);
  for (const c of casesAt(w, true)) none(c.judge(ruleRun(rate, c.puts).y), `by the issue's rule at ${rate} Hz, ${c.name}`);
  const [late, early] = [casesAt(w, false)[2]!, casesAt(w, false)[4]!];
  expect(some(late.judge(ruleRun(rate, late.puts, 'no_coyote').y), 'a controller that ignores the coyote window'), 'the judge names the jump').toMatch(/jumps at step/);
  expect(some(early.judge(ruleRun(rate, early.puts, 'no_coyote').y), 'a controller that jumps on a press in the air'), 'the judge names the jump').toMatch(/jumps at step/);
  const kept = casesAt(w, false)[3]!;
  if (w.buffer > 1) {
    const twice = { ...kept, puts: [RUN, press(w.probe.landing - 1)] };
    expect(some(twice.judge(ruleRun(rate, twice.puts, 'keeps_buffer').y), 'a controller that keeps the buffer after it fires'), 'the judge counts the jumps').toMatch(/one press gives 2 jumps/);
  }
  return w;
}
function baked(w: Windows, second: boolean): void {
  const cases = casesAt(w, second);
  const p = sidePiece({ rate: w.rate });
  const replies = onHost(cases.map((c) => sideBake(p, c.puts, w.rate, w.steps)));
  cases.forEach((c, i) => {
    const what = `the side piece at ${w.rate} Hz, ${c.name}`;
    const run = bakedRun(replies[i]!, w.steps, what);
    const rule = ruleRun(w.rate, c.puts);
    none(c.judge(run.y), what);
    none(run.x.flatMap((x, k) => (within(x, rule.x[k]!, 1e-9) && within(run.y[k]!, rule.y[k]!, 1e-9) ? [] : [`step ${k}: (${x}, ${run.y[k]}), where the rule gives (${rule.x[k]}, ${rule.y[k]})`])), `${what}: the body is where the issue's rule puts it at every step`);
  });
}

describe(`${AC[5]} the coyote window and the jump buffer are counted in steps as round(seconds × rate), and one press gives one jump`, () => {
  it(`${AC[5]} at 60 Hz a jump entry stamped 7 steps after the last grounded step jumps and one stamped 8 steps after doesn't, a second press 2 steps after a coyote jump doesn't jump again, a press 6 steps before landing jumps on the landing step, one 7 steps before doesn't, and one press gives one jump`, () => {
    baked(ruled(60, 7, 6), true);
  }, TIMEOUT);

  it(`${AC[5]} at 30 and 120 Hz the windows are 4 and 14 steps and the buffers 3 and 12`, () => {
    baked(ruled(30, 4, 3), false);
    baked(ruled(120, 14, 12), false);
  }, TIMEOUT);

  it(`${AC[5]} side.feel reads the latest jump the coyote window takes and the earliest press the buffer keeps at 30, 60 and 120 Hz, and passes the controller that counts them as round(seconds × rate)`, async () => {
    const { hub, play } = await stage();
    const want: Record<number, [number, number, number, number]> = { 30: [5, 3, 4, 3], 60: [9, 6, 7, 6], 120: [18, 12, 14, 12] };
    for (const rate of RATES) {
      const w = windowsAt(rate);
      expect([w.probe.run, w.coyote, w.buffer], `by the rule at ${rate} Hz: the steps to run speed and the two windows`).toEqual([want[rate]![0], want[rate]![2], want[rate]![3]]);
      const r = await runFeel(hub, keepSide(rate), play);
      expect([r.outcome, r.failures.map((f) => f.message)], `side.feel passes the controller at ${rate} Hz: ${shown(r)}`).toEqual(['passed', []]);
      const f = measuresOf(r, `side.feel at ${rate} Hz`);
      expect([f.rate, f.measures.to_run.steps, f.measures.to_stop.steps, f.measures.coyote.steps, f.measures.buffer.steps], `at ${rate} Hz side.feel reads ${want[rate]!.join(', ')} steps to run speed, to stop, of coyote window and of buffer`).toEqual([rate, ...want[rate]!]);
      expect([f.measures.coyote.want, f.measures.buffer.want], 'and wants the locked feel\'s seconds × the rate, rounded').toEqual([w.coyote, w.buffer]);
      expect([within(f.measures.to_run.want, FORM.feel.to_run * rate, 1e-9), within(f.measures.to_stop.want, FORM.feel.to_stop * rate, 1e-9)], 'and the two times as seconds × the rate').toEqual([true, true]);
    }
  }, TIMEOUT);

  it(`${AC[5]} planted controllers that ignore the coyote window, keep the buffer after it fires, or count 7 and 6 steps at every rate each fail side.feel, naming the window, the rate and the step`, async () => {
    const { pool, hub, play } = await stage();
    const fails = async (controller: Controller, rate: number, window: 'coyote' | 'buffer', step: number, shows: { puts: Put[]; jumps: number[] }): Promise<void> => {
      const what = `the controller ${controller} at ${rate} Hz`;
      const w = windowsAt(rate, controller);
      const at = keepSide(rate, controller);
      const own = await played(pool, at, rate, w.steps, shows.puts);
      expect(jumpSteps(own.y), `${what} jumps at steps ${shows.jumps.join(' and ')} in this suite's own play`).toEqual(shows.jumps);
      const r = await runFeel(hub, at, play);
      expect(r.outcome, `side.feel fails ${what}: ${shown(r)}`).toBe('failed');
      const message = failureOf(r, window, what);
      expect([word(`${rate} Hz`).test(message), word(`step ${step}`).test(message)], `the failure names ${rate} Hz and step ${step}: ${message}`).toEqual([true, true]);
    };
    const at60 = windowsAt(60);
    const [g, l] = [at60.probe.fall, at60.probe.landing];
    expect(rose(ruleRun(60, [RUN, press(g + 9)], 'no_coyote').y, g + 9), 'by the rule, a controller with no coyote window jumps 9 steps after the last grounded step').toBe(true);
    await fails('no_coyote', 60, 'coyote', g + at60.coyote + 2, { puts: [RUN, press(g + at60.coyote + 2)], jumps: [g + at60.coyote + 2] });
    await fails('keeps_buffer', 60, 'buffer', l + 1, { puts: [RUN, press(l - 1)], jumps: [l, l + 1] });
    const at30 = windowsAt(30);
    await fails('fixed_windows', 30, 'coyote', at30.probe.fall + at30.coyote + 2, { puts: [RUN, press(at30.probe.fall + at30.coyote + 2)], jumps: [at30.probe.fall + at30.coyote + 2] });
    await fails('fixed_windows', 30, 'buffer', at30.probe.landing - at30.buffer - 2, { puts: [RUN, press(at30.probe.landing - at30.buffer - 2)], jumps: [at30.probe.landing] });
    const at120 = windowsAt(120);
    await fails('fixed_windows', 120, 'coyote', at120.probe.fall + 7, { puts: [RUN, press(at120.probe.fall + 8)], jumps: [] });
    await fails('fixed_windows', 120, 'buffer', at120.probe.landing - 6, { puts: [RUN, press(at120.probe.landing - 7)], jumps: [] });
  }, TIMEOUT);
});
