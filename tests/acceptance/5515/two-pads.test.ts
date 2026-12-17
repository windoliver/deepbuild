import { describe, expect, it } from 'vitest';
import { STEP, prebuild, same, useTemp } from '../541/helpers.ts';
import { useWeb } from '../541/web.ts';
import { A, B, asRead, down, isRepeat, playWeb, readText, southPads, twoContexts, up, wanted, written, type Run, type Want } from './helpers.ts';

const AC1 = '#5515.5c796a10';
const AC2 = '#5515.92db4118';

prebuild('deep-show');
const temp = useTemp();
const web = useWeb();

const PRESSES: [number, number] = [10, 20];
const FIRST: [number, number] = [30, 40];
const REVERSED: [number, number] = [40, 30];
const FIRST_REPEAT_AT = 35;

const runs = new Map<string, Promise<Run>>();
function run(letGo: [number, number]): Promise<Run> {
  const key = letGo.join('-');
  const what = `two standard pads: pad 0 presses south at step 10 (A, context 0), pad 1 at step 20 (B, context 1); pad 0 lets go at step ${letGo[0]}, pad 1 at step ${letGo[1]}`;
  if (!runs.has(key)) runs.set(key, playWeb(web, temp, 'two-contexts', twoContexts(), southPads(PRESSES, letGo), [], what));
  return runs.get(key)!;
}

function sameAs(list: Run['moves'], want: Want[]): boolean {
  return list.length === want.length && list.every((e, i) => e.t === want[i]!.step * STEP && same(e.value, want[i]!.value));
}
function readsMatchTrack(r: Run, what: string): void {
  const track = r.moves.map(asRead);
  const read = r.reads.map(({ tag, of, repeat }) => ({ tag, of, repeat }));
  expect(read, `${what}: the logic item reads ${r.reads.map(readText).join('; ') || 'nothing'}; the track holds ${track.map(readText).join('; ') || 'nothing'}`).toEqual(track);
}
const ofAction = (e: Run['moves'][number], action: number): boolean => isRepeat(e) && (e.value as { action?: number }).action === action;

describe(`${AC1} two pads hold south in two contexts`, () => {
  it(`${AC1} the nonrepeat entries are A down at 10, B down at 20, A up at 30 and B up at 40, each once, and the logic item reads the track's actions`, async () => {
    const r = await run(FIRST);
    const nonrepeat = r.moves.filter((e) => !isRepeat(e));
    const want: Want[] = [{ value: down(A), step: 10 }, { value: down(B), step: 20 }, { value: up(A), step: 30 }, { value: up(B), step: 40 }];
    expect(sameAs(nonrepeat, want), `the nonrepeat entries of moves are ${written(nonrepeat)}; want ${wanted(want)}`).toBe(true);
    readsMatchTrack(r, 'pad 0 lets go first');
  });

  it(`${AC1} reversing release order swaps only the two up entries`, async () => {
    const first = (await run(FIRST)).moves.filter((e) => !isRepeat(e));
    const r = await run(REVERSED);
    const nonrepeat = r.moves.filter((e) => !isRepeat(e));
    const want: Want[] = [{ value: down(A), step: 10 }, { value: down(B), step: 20 }, { value: up(B), step: 30 }, { value: up(A), step: 40 }];
    expect(sameAs(nonrepeat, want), `with pad 1 letting go at 30 and pad 0 at 40 the nonrepeat entries of moves are ${written(nonrepeat)}; want ${wanted(want)} (the first ordering wrote ${written(first)})`).toBe(true);
    readsMatchTrack(r, 'pad 1 lets go first');
  });
});

describe(`${AC2} B's repeat follows B's own hold`, () => {
  it(`${AC2} in the first ordering B's first repeat is at step 35 with its press's serial, no repeat follows B's release, and A has none`, async () => {
    const r = await run(FIRST);
    const bRepeats = r.moves.filter((e) => ofAction(e, B));
    const first = bRepeats[0];
    expect(first ? { step: first.t / STEP, value: first.value } : `no repeat of B; moves holds ${written(r.moves)}`, 'B\'s first repeat').toEqual({ step: FIRST_REPEAT_AT, value: { action: B, repeat: 1 } });
    const bDown = r.moves.find((e) => same(e.value, down(B)));
    expect(bDown, `B's press at step 20 is on the track: ${written(r.moves)}`).toBeTruthy();
    expect(first!.serial, `B's first repeat carries the serial of B's press (${String(bDown!.serial)})`).toBe(bDown!.serial);
    const bUp = r.moves.findIndex((e) => same(e.value, up(B)));
    expect(bUp, `B's release is on the track: ${written(r.moves)}`).toBeGreaterThanOrEqual(0);
    const after = bRepeats.filter((e) => r.moves.indexOf(e) > bUp || e.t > r.moves[bUp]!.t);
    expect(written(after), `no repeat of B follows B's release at step ${r.moves[bUp]!.t / STEP}`).toBe('no entry');
    expect(written(r.moves.filter((e) => ofAction(e, A))), 'A, whose key_repeat is off, writes no repeat').toBe('no entry');
    const read = r.reads.find((x) => x.tag === 0 && x.of === B && x.repeat === 1);
    expect(read, `the logic item reads B's first repeat; it reads ${r.reads.map(readText).join('; ') || 'nothing'}`).toBeTruthy();
  });
});
