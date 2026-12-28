import { describe, expect, it } from 'vitest';
import { DOC, LOCK_SURFACE, Script, TIMEOUT, atStep, criterion, heldText, lockOf, lookFailures, lookOf, looksOn, named, none, prebuild, presented, runShow, scenario, trackOf, useTemp, type Entry } from './helpers.ts';
import { lookDoc } from './fixtures.ts';

const CRITERION = "Through the input seam's test backend, a lock whose first motion reports (812, −340) px, followed on the same step of a 60 Hz logic item by a motion of (1, 0) px, writes one look entry (16, 0); a planted router that keeps the first motion writes (13,008, −5,440), turning the camera by the spike, and fails, naming the entry";
const AC = criterion(8, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(1);
const CENTRE: [number, number] = [240, 120];
const FIRST: [number, number] = [812, -340];
const NEXT: [number, number] = [1, 0];
const K = 300;
const AGAIN = 400;
const SECOND_FIRST: [number, number] = [500, 250];
const SECOND_NEXT: [number, number] = [2, 0];

interface Play { looks: Entry[]; failures: string[] }
let played: Play | null = null;
function play(): Play {
  if (played) return played;
  const evidence = temp();
  const s = new Script();
  const shown = s.present(D, lookDoc(evidence));
  s.click(CENTRE, atStep(K - 20));
  const locked = s.lock();
  s.motion(FIRST, atStep(K + 0.25));
  s.motion(NEXT, atStep(K + 0.5));
  s.key('Escape', 'Escape', atStep(K + 40));
  s.click(CENTRE, atStep(AGAIN - 20));
  const relocked = s.lock();
  s.motion(SECOND_FIRST, atStep(AGAIN + 0.25));
  s.motion(SECOND_NEXT, atStep(AGAIN + 0.5));
  const track = s.track(D, atStep(AGAIN + 6));
  const r = runShow(scenario(evidence, [{ doc: D }], s.calls), 'the look piece with two locks, each followed by two motions on one step', LOCK_SURFACE);
  presented(r[shown]!, 'the look piece');
  const failures: string[] = [];
  for (const [i, what] of [[locked, 'the first press'], [relocked, 'the press after Esc']] as const) {
    const state = lockOf(r[i]!, `after ${what}`);
    if (state.held?.control !== 'moves') failures.push(`after ${what} the pointer is ${heldText(state)}, want locked to moves`);
  }
  played = { looks: looksOn(trackOf(r[track]!, 'the track').entries, 'moves'), failures };
  return played;
}
const spike = (e: Entry | undefined, first: [number, number], next: [number, number]): string => {
  const l = e ? lookOf(e) : null;
  return l && l.dx === 16 * (first[0] + next[0]) && l.dy === 16 * (first[1] + next[1]) ? `${named(e!)} holds the lock's first motion (${first[0]}, ${first[1]}) px, 16 × (${first[0] + next[0]}, ${first[1] + next[1]}), which the router drops` : '';
};

describe(`${AC} the first look motion after a lock`, () => {
  it(`${AC} a lock whose first motion reports (812, −340) px, followed on the same step of a 60 Hz logic item by a motion of (1, 0) px, writes one look entry (16, 0)`, () => {
    expect([16 * (FIRST[0] + NEXT[0]), 16 * (FIRST[1] + NEXT[1])], 'what a router that keeps the first motion writes').toEqual([13_008, -5_440]);
    const { looks, failures } = play();
    none(failures, 'the lock');
    const first = looks.filter((e) => e.step < AGAIN - 20);
    const kept = spike(first[0], FIRST, NEXT);
    none(kept ? [kept, `want one look entry (16, 0)`] : lookFailures(first, [{ dx: 16, dy: 0, step: K }], 'the first motion (812, −340) px and (1, 0) px on step 300'), 'the first lock\'s look entry');
  }, TIMEOUT);

  it(`${AC} each lock drops its own first motion: after Esc and a new press, a first motion of (500, 250) px and a motion of (2, 0) px write one look entry (32, 0)`, () => {
    const { looks, failures } = play();
    none(failures, 'the lock');
    const second = looks.filter((e) => e.step >= AGAIN - 20);
    const kept = spike(second[0], SECOND_FIRST, SECOND_NEXT);
    none(kept ? [kept, 'want one look entry (32, 0)'] : lookFailures(second, [{ dx: 32, dy: 0, step: AGAIN }], 'the second lock\'s first motion (500, 250) px and (2, 0) px on step 400'), 'the second lock\'s look entry');
  }, TIMEOUT);
});
