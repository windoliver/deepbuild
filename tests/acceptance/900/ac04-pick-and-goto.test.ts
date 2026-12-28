import { describe, expect, it } from 'vitest';
import { EASE_S, SECOND_RESULT, findDoc, keyNamed } from './fixtures.ts';
import {
  AC, DOC, MS, TIMEOUT, Script, arr, binOf, none, obj, pickEntriesOf, prebuild, presented, pxFromCenter, runShow, scenario, secondResultCenter, show,
  typeChangAndPickSecond, useTemp, viewOf, type JsonObject,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const KEY = keyNamed(SECOND_RESULT);
const WANT = { control: 'pick', value: { set: 0, key: [KEY, 0] }, writer: 'you' };
const brief = (e: JsonObject): JsonObject => ({ control: e['control'] ?? null, value: e['value'] ?? null, writer: e['writer'] ?? null });

interface Run { appended: JsonObject[]; track: JsonObject[]; px: Record<'before' | 'mid' | 'after' | 'cut', number> }
function pickAndGo(reducedMotion: boolean, what: string): Run {
  const s = new Script();
  const shown = s.present(DOC(4), findDoc('goto'));
  const before = s.scope();
  const p = typeChangAndPickSecond(s);
  const upAt = s.now;
  const at = (ms: number): number => { s.wait((upAt + ms * MS - s.now) / MS); return s.scope(0); };
  const cut = at(20);
  const mid = at((EASE_S * 1000) / 2);
  const after = at(EASE_S * 1000 + 50);
  const track = s.track(DOC(4));
  const r = runShow(binOf(), scenario(temp(), [DOC(4)], s.calls, { reducedMotion }), what);
  presented(r[shown]!, what);
  const center = secondResultCenter();
  const px = (i: number, label: string): number => pxFromCenter(viewOf(r[i]!, `${what}: the scope ${label}`), center);
  return {
    appended: pickEntriesOf(r, p, what),
    track: arr(r[track]!['track'], `${what}: track`).map((e, i) => obj(e, `${what}: track[${i}]`)),
    px: { before: px(before, 'before the pick'), cut: px(cut, '20 ms after the pick'), mid: px(mid, 'half way through the ease'), after: px(after, 'after the ease') },
  };
}

describe(`${AC[4]} picking the second result writes its key, and camera.goto on the pick flies to the row`, () => {
  it(`${AC[4]} picking the second result, ${SECOND_RESULT}, writes its key on the input track as one pick entry`, () => {
    const run = pickAndGo(false, 'AC4 the pick');
    expect(run.appended.map(brief), `AC4 the click on ${SECOND_RESULT} appends exactly one pick entry with key ${KEY}`).toEqual([WANT]);
    expect(run.track.filter((e) => e['control'] === 'pick').map(brief), 'AC4 the input track holds that pick entry').toEqual([WANT]);
  }, TIMEOUT);

  it(`${AC[4]} camera.goto on that pick eases over 0.4 s and then centers the view on the row within 0.5 px`, () => {
    const { px } = pickAndGo(false, 'AC4 the goto');
    const failures: string[] = [];
    if (px.before <= 0.5) failures.push(`the view starts on ${SECOND_RESULT} already (${px.before} px), so no goto is seen`);
    if (!(px.mid > 0.5 && px.mid < px.before - 0.5)) failures.push(`half way through the 0.4 s ease the view is ${px.mid} px from the row, from ${px.before} px: not between, so it doesn't ease`);
    if (!(px.after <= 0.5)) failures.push(`after the 0.4 s ease the view's center is ${px.after} px from ${SECOND_RESULT}'s center, not within 0.5 px`);
    none(failures, `AC4 the goto (${show(px)})`);
  }, TIMEOUT);

  it(`${AC[4]} with reduced motion camera.goto cuts to the row`, () => {
    const { px, appended } = pickAndGo(true, 'AC4 the goto with reduced motion');
    expect(appended.map(brief), 'AC4 with reduced motion the click still appends the one pick entry').toEqual([WANT]);
    const failures: string[] = [];
    if (!(px.cut <= 0.5)) failures.push(`20 ms after the pick the view is ${px.cut} px from ${SECOND_RESULT}'s center: it doesn't cut`);
    if (!(px.after <= 0.5)) failures.push(`after the ease's span the view is ${px.after} px from ${SECOND_RESULT}'s center`);
    none(failures, `AC4 the cut (${show(px)})`);
  }, TIMEOUT);
});
