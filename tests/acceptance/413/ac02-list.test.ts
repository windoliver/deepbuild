import { describe, expect, it } from 'vitest';
import { LAST_FIRST, PLAIN_LIST, ROWS, VISIBLE } from './programs.ts';
import { LIST, LIST_BRAIN, LIST_SCROLL, listDoc, packCheckLine, uiPack, writePackFolder } from './widgets.ts';
import {
  AC, DOC, STEP, Script, TIMEOUT, appendedOf, arr, arrayAt, binOf, firstReading, logicOf, none, obj, prebuild, presented,
  runLogic, runShow, scenario, show, useTemp, type JsonValue,
} from './helpers.ts';

prebuild('deep-show', 'deep-logic');
const temp = useTemp();
const D = DOC(2);
const OVER_AREA: [number, number] = [120, 120];
const WHEELS = [20.5, 25.5, 30.5].map((s) => s * STEP);
const SPATIAL_AT = 38 * STEP;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const first = `${LIST_BRAIN}.first`;
const valueOf = (v: JsonValue | undefined): string => JSON.stringify(Array.isArray(v) && v.length === 1 ? v[0] : v);

describe(`${AC[2]} ui.list@1 over 200 rows with 10 visible: the wheel, End, and a planted program that skips its clamp`, () => {
  it(`${AC[2]} three wheel lines move list1.scroll to 3, first reads 3 and rows 3 to 12 draw; End moves it to 199 and first reads 190`, () => {
    const s = new Script();
    const shown = s.present(D, listDoc());
    const wheels = WHEELS.map((t) => s.wheel(OVER_AREA, t));
    s.press('Tab', 40.5 * STEP);
    const end = s.press('End', 50.5 * STEP);
    const ran = s.logic(D, 90);
    const drawn = s.spatial(D, SPATIAL_AT);
    const r = runShow(binOf('deep-show'), scenario(temp(), [D], writePackFolder(temp(), uiPack()), s.calls), 'the list, three wheel lines then End');
    presented(r[shown]!, 'the list document');
    const failures: string[] = [];
    let thirdAt = WHEELS[2]!;
    wheels.forEach((i, n) => {
      const own = appendedOf(r[i]!, `wheel line ${n + 1}`).filter((e) => e.control === LIST_SCROLL);
      if (own.length !== 1 || own[0]!.value !== n + 1) failures.push(`wheel line ${n + 1} over the area appends ${show(own)} to ${LIST_SCROLL}, not one entry of ${n + 1}`);
      else if (n === 2) thirdAt = own[0]!.t;
    });
    const ended = appendedOf(r[end]!, 'End').filter((e) => e.control === LIST_SCROLL);
    if (ended.length !== 1 || ended[0]!.value !== ROWS - 1) failures.push(`End appends ${show(ended)} to ${LIST_SCROLL}, not one entry of ${ROWS - 1}`);
    const run = logicOf(r[ran]!, 'the list\'s logic run');
    const afterThird = firstReading(thirdAt);
    if (valueOf(arrayAt(run, afterThird, first) ?? undefined) !== '3') failures.push(`${first} reads ${show(arrayAt(run, afterThird, first))} at step ${afterThird}, after the third wheel line, not 3`);
    if (ended.length === 1) {
      const afterEnd = firstReading(ended[0]!.t);
      if (valueOf(arrayAt(run, afterEnd, first) ?? undefined) !== String(LAST_FIRST)) failures.push(`${first} reads ${show(arrayAt(run, afterEnd, first))} at step ${afterEnd}, after End, not ${LAST_FIRST}`);
    }
    expect(r[drawn]!['code'], `the spatial call answers the list document: ${show(r[drawn])}`).toBeUndefined();
    const hits = arr(arr(r[drawn]!['results'], 'spatial: results')[0], 'spatial: results[0]').map(String).filter((id) => id.startsWith(`${LIST}.rows#`));
    const rows = hits.map((id) => Number(id.slice(`${LIST}.rows#`.length))).sort((a, b) => a - b);
    const want = Array.from({ length: VISIBLE }, (_, i) => 3 + i);
    if (!same(rows, want)) failures.push(`at step ${SPATIAL_AT / STEP} the list draws rows ${show(rows)}, not rows 3 to 12`);
    none(failures, 'the list played');
  }, TIMEOUT);

  it(`${AC[2]} the planted list program that skips its clamp reads 199 after End, fails its pack fixture expecting 190, and the pack is refused naming the fixture and the array`, () => {
    const logic = binOf('deep-logic');
    const [good] = runLogic(logic, [packCheckLine(uiPack())], 'the ui pack\'s check');
    expect(good!['ok'], `the ui pack with its clamped list program passes its pack check: ${show(good, 2000)}`).toBe(true);
    const planted = uiPack({ list: { ...PLAIN_LIST, clamp: false } });
    const [reply] = runLogic(logic, [packCheckLine(planted)], 'the planted pack\'s check');
    expect(reply!['ok'], `the pack with the unclamped list program is refused: ${show(reply, 2000)}`).toBe(false);
    expect(reply!['code'], 'the refusal is the pack\'s').toBe('pack_refused');
    const refusals = arr(reply!['refusals'], 'pack_check: refusals').map((x, i) => obj(x, `refusals[${i}]`));
    const named = refusals.find((x) => x['fixture'] === planted.listFixture.sha && x['array'] === 'first');
    expect(named, `a refusal names the fixture ${planted.listFixture.sha} and the array first: ${show(refusals, 2000)}`).toBeDefined();
    expect(valueOf(named!['expected']), 'the fixture expects first 190 after End').toBe(String(LAST_FIRST));
    expect(valueOf(named!['actual']), 'the planted program reads 199 after End').toBe(String(ROWS - 1));
  }, TIMEOUT);
});
