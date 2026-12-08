import { describe, expect, it } from 'vitest';
import { runKit } from '../../../packages/conformance/src/index.ts';
import { AC, SPACE_EXPECT, agreeFields, gridIface } from './fixtures.ts';
import {
  TIMEOUT, agree, agreeKit, agreeSpec, caughtNaming, courseInput, keepSpace, lockPlay, logicBin, prebuild, runFill, runPlays, shown, stage, word, type Obj, type Result,
} from './helpers.ts';

prebuild(() => { logicBin(); });

const { jump: _jump, ...NO_JUMP } = SPACE_EXPECT as Record<string, Obj>;
const said = (r: Result): string => r.failures.map((f) => f.message).join(' | ');

describe(`${AC[6]} controls.agree is BLOCKED or INVALID, never PASS, when the brief can't say what a control does`, () => {
  it(`${AC[6]} a declared action without an expectation in the brief makes the check BLOCKED, naming the action, never PASS`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('clean');
    const { r } = await agree(s, agreeSpec(courseInput(at, play), agreeFields(NO_JUMP)));
    expect(r.outcome, `controls.agree is BLOCKED when jump has no expectation: ${shown(r)}`).toBe('missing');
    expect([said(r).includes('BLOCKED'), word('jump').test(said(r))], `it says BLOCKED, naming jump: ${said(r)}`).toEqual([true, true]);
  }, TIMEOUT);

  it(`${AC[6]} a definition whose move speed reads 2 m/s where the locked brief says 4 m/s is INVALID, naming the field, before any run`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('clean');
    const moved = { ...SPACE_EXPECT, move: { ...(SPACE_EXPECT['move'] as Obj), speed: 2 } };
    const { r, plays } = await agree(s, agreeSpec(courseInput(at, play), agreeFields(moved), agreeFields()));
    expect([r.outcome === 'passed', r.testsRun], `controls.agree doesn't pass and counts no run: ${shown(r)}`).toEqual([false, 0]);
    expect(runPlays(plays).length, 'no replica call played a step').toBe(0);
    expect([said(r).includes('INVALID'), word('move').test(said(r)), word('speed').test(said(r))], `it says INVALID, naming the field move's speed: ${said(r)}`).toEqual([true, true, true]);
  }, TIMEOUT);

  it(`${AC[6]} a requirement naming controls.agree on a grid interface is refused at check, naming the form`, async () => {
    const s = await stage();
    const { at } = await keepSpace('clean');
    const { r, plays } = await agree(s, agreeSpec(courseInput(at, await lockPlay(gridIface()))));
    expect([r.outcome === 'passed', r.testsRun], `controls.agree on a grid interface doesn't pass and counts no run: ${shown(r)}`).toEqual([false, 0]);
    expect(runPlays(plays).length, 'no replica call played a step').toBe(0);
    expect(word('grid').test(said(r)), `the refusal names the grid form: ${said(r)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[6]} a planted check in the conformance kit that passes an action the brief gives no expectation fails the kit, naming the action`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('clean');
    const k = await agreeKit(s.pool);
    const wrong = await runFill(k.fill('passes-unexpected'), agreeSpec(courseInput(at, play), agreeFields(NO_JUMP)));
    expect(wrong.outcome, `the planted check passes the piece whose jump has no expectation: ${shown(wrong)}`).toBe('passed');
    const report = await runKit(k.kit as never, k.fill('passes-unexpected') as never, { parts: ['fixed'] }) as unknown as Obj;
    expect(report['verdict'], `the kit fails the planted check: ${JSON.stringify(report['cases']).slice(0, 1500)}`).toBe('FAIL');
    expect(caughtNaming(report, (m) => ['move', 'turn', 'jump', 'climb'].some((a) => word(a).test(m))).length, 'a failed case names the action').toBeGreaterThan(0);
  }, TIMEOUT);
});
