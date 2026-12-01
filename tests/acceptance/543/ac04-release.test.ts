import { describe, expect, it } from 'vitest';
import {
  CARD_ASK, DOC, LOCK_SURFACE, P1, P2, SESSION, STEP, Script, TIMEOUT, appendedOf, arr, atSeconds, atStep, criterion, heldText, isObject, lockOf, lookOf, looksOn, named, none, num,
  obj, prebuild, presented, runShow, same, scenario, show, trackOf, transcriptText, useTemp, type Entry, type JsonObject, type LockState, type ScenarioOptions,
} from './helpers.ts';
import { LOOK_ACTIONS, lookDoc } from './fixtures.ts';

const CRITERION = "With the pointer locked, Esc releases it and writes no entry, though the current context binds Esc; a question card presenting releases it before the card's first frame, and the card arms as usual; focus moving to another panel releases it; after each release, motion writes no look entry until the next press; a synthetic press from another process, without a serial, doesn't lock; and a planted router that keeps the lock while the card shows fails, naming the card";
const AC = criterion(4, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(1);
const CENTRE: [number, number] = [240, 120];
const CLOSE = LOOK_ACTIONS.indexOf('close');
const LOCK = 200;
const LIVE = 210;
const RELEASE = 220;
const DEAD = 230;
const stepOf = (t: number): string => (t / STEP).toFixed(2);

interface Lead { s: Script; shown: number }
function lockAndLook(evidence: string, more: JsonObject = {}): Lead {
  const s = new Script();
  const shown = s.present(D, lookDoc(evidence));
  s.click(CENTRE, atStep(LOCK), more);
  s.motion([0, 0], atStep(LOCK + 5));
  s.motion([1, 0], atStep(LIVE + 0.5));
  return { s, shown };
}
const play = (evidence: string, s: Script, what: string, o: ScenarioOptions = {}): JsonObject[] => runShow(scenario(evidence, [{ doc: D }], s.calls, o), what, LOCK_SURFACE);
const looksText = (looks: Entry[]): string => looks.map(named).join('; ') || 'none';
function liveFailures(looks: Entry[]): string[] {
  const live = looks.find((e) => e.step >= LIVE && e.step <= LIVE + 1);
  const l = live ? lookOf(live) : null;
  return l && l.dx === 16 && l.dy === 0 ? [] : [`while locked, the motion (1, 0) px on step ${LIVE} writes ${live ? named(live) : 'no look entry'}, want the look entry (16, 0): the lock was live before its release`];
}
function releaseFailures(state: LockState, cause: string, at: number, what: string): string[] {
  const failures: string[] = [];
  if (state.held) failures.push(`after ${what} the pointer is still ${heldText(state)}`);
  const release = state.transcript.find((e) => e.event === 'release');
  if (!release) failures.push(`the transcript holds no release after ${what}: ${transcriptText(state)}`);
  else {
    if (release.cause !== cause) failures.push(`the release after ${what} names the cause ${release.cause}, want ${cause}`);
    if (release.t > at) failures.push(`the release after ${what} comes at step ${stepOf(release.t)}, after ${what} at step ${stepOf(at)}; it releases at once`);
    if (release.control !== 'moves') failures.push(`the release after ${what} names the control ${release.control}, want moves`);
  }
  return failures;
}
function deadFailures(looks: Entry[], from: number, to: number, what: string): string[] {
  return looks.filter((e) => e.step >= from && e.step < to).map((e) => `after ${what}, the motion on step ${Math.floor(e.step)} writes ${named(e)}; motion writes no look entry until the next press`);
}

describe(`${AC} what releases the pointer lock`, () => {
  it(`${AC} with the pointer locked, Esc releases it and writes no entry, though the current context binds Esc; after the release, motion writes no look entry until the next press`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, lookDoc(evidence));
    const bound = s.key('Escape', 'Escape', atStep(100));
    s.click(CENTRE, atStep(LOCK));
    s.motion([0, 0], atStep(LOCK + 5));
    s.motion([1, 0], atStep(LIVE + 0.5));
    const esc = s.key('Escape', 'Escape', atStep(RELEASE));
    const after = s.lock(atStep(RELEASE + 1));
    s.motion([2, 0], atStep(DEAD + 0.5));
    s.motion([2, 0], atStep(DEAD + 1.5));
    s.click(CENTRE, atStep(240));
    const again = s.lock();
    s.motion([0, 0], atStep(245));
    s.motion([3, 0], atStep(250.5));
    const track = s.track(D, atStep(260));
    const r = play(evidence, s, 'the look piece with Esc before the lock, Esc while locked, and a second press');
    presented(r[shown]!, 'the look piece');
    const unlocked = appendedOf(r[bound]!, 'Esc before any lock');
    expect(unlocked.length === 1 && same(unlocked[0]!.value, { action: CLOSE, repeat: 0 }), `the current context binds Esc: before any lock it writes close's index ${CLOSE}, got ${looksText(unlocked)}`).toBe(true);
    const held = trackOf(r[track]!, 'the track');
    const looks = looksOn(held.entries, 'moves');
    const failures = liveFailures(looks);
    for (const e of appendedOf(r[esc]!, 'Esc while locked')) failures.push(`Esc while the pointer is locked writes ${named(e)}; it releases the lock and writes no entry`);
    const actions = held.entries.filter((e) => e.control === 'moves' && lookOf(e) === null);
    if (actions.length !== 1) failures.push(`the track holds ${actions.length} entries of moves that aren't looks (${looksText(actions)}), want the one Esc wrote before the lock`);
    failures.push(...releaseFailures(lockOf(r[after]!, 'after Esc'), 'esc', s.atOf(esc), 'Esc'));
    failures.push(...deadFailures(looks, DEAD, 240, 'Esc'));
    const relocked = lockOf(r[again]!, 'after the next press');
    if (relocked.held?.control !== 'moves') failures.push(`after the next press the pointer is ${heldText(relocked)}, want locked to moves again`);
    const next = looks.filter((e) => e.step >= 250);
    const l = next[0] ? lookOf(next[0]) : null;
    if (next.length !== 1 || !l || l.dx !== 48 || l.dy !== 0) failures.push(`after the next press, the motion (3, 0) px on step 250 writes ${looksText(next)}, want the look entry (48, 0)`);
    none(failures, 'Esc while the pointer is locked');
  }, TIMEOUT);

  it(`${AC} a question card presenting releases it before the card's first frame, and the card arms as usual`, () => {
    const evidence = temp();
    const cardAt = atStep(240);
    const { s, shown } = lockAndLook(evidence);
    s.motion([2, 0], atStep(300.5));
    const after = s.lock(atStep(302));
    const track = s.track(D, atStep(310));
    const card = s.call({ call: 'card' }, atSeconds(8));
    const r = play(evidence, s, 'the look piece locked when a question card presents', { cardAt });
    presented(r[shown]!, 'the look piece');
    const q = new Script();
    q.present(D, lookDoc(evidence));
    const usual = q.call({ call: 'card' }, atSeconds(8));
    const r2 = play(evidence, q, 'the same card with no lock', { cardAt });

    const states = (reply: JsonObject, what: string): { state: string; at: number }[] =>
      arr(obj(reply['card'], `${what}: card (${show(reply, 400)})`)['states'], `${what}: card.states`).filter(isObject).map((x) => ({ state: String(x['state']), at: num(x['at'], 'a state\'s at') }));
    const [with_, without] = [states(r[card]!, 'the card after the lock'), states(r2[usual]!, 'the card with no lock')];
    const first = without.find((x) => x.state === 'presented');
    expect(first && without.some((x) => x.state === 'armed'), `the fixture's card presents and arms within 8 s with no lock: ${show(without)}`).toBe(true);
    const looks = looksOn(trackOf(r[track]!, 'the track').entries, 'moves');
    const failures = liveFailures(looks);
    const state = lockOf(r[after]!, 'after the card presents');
    const release = state.transcript.find((e) => e.event === 'release');
    const named_ = `the question card ${CARD_ASK}, whose first frame is at step ${stepOf(first!.at)}`;
    if (state.held || !release) failures.push(`${named_}: the pointer is still ${heldText(state)} while the card shows (transcript: ${transcriptText(state)}); the card presenting releases it`);
    else {
      if (release.cause !== 'card') failures.push(`${named_}: the release names the cause ${release.cause}, want card`);
      if (release.t > first!.at) failures.push(`${named_}: the release comes at step ${stepOf(release.t)}, after the card's first frame`);
    }
    failures.push(...deadFailures(looks, 240, 310, named_));
    if (!same(with_, without)) failures.push(`${named_}: with the lock its states are ${show(with_)}, without ${show(without)}; the card arms as usual`);
    none(failures, 'the question card presenting while the pointer is locked');
  }, TIMEOUT);

  it(`${AC} focus moving to another panel releases it; after the release, motion writes no look entry until the next press`, () => {
    const evidence = temp();
    const { s, shown } = lockAndLook(evidence);
    const other: [number, number] = [P2[0] + 100, 100];
    const away = s.input({ type: 'down', pos: other, button: 'primary' }, atStep(RELEASE), 'p2');
    s.input({ type: 'up', pos: other, button: 'primary' }, atStep(RELEASE) + 1, 'p2');
    const after = s.lock(atStep(RELEASE + 1));
    s.motion([2, 0], atStep(DEAD + 0.5));
    s.click(CENTRE, atStep(240));
    const again = s.lock();
    s.motion([0, 0], atStep(245));
    s.motion([3, 0], atStep(250.5));
    const track = s.track(D, atStep(260));
    const r = play(evidence, s, 'the look piece locked when a press in another panel takes keyboard focus', { panels: { p1: P1, p2: P2 } });
    presented(r[shown]!, 'the look piece');
    const looks = looksOn(trackOf(r[track]!, 'the track').entries, 'moves');
    const failures = liveFailures(looks);
    failures.push(...releaseFailures(lockOf(r[after]!, 'after focus moves'), 'focus', s.atOf(away), 'focus moving to the panel p2'));
    failures.push(...deadFailures(looks, DEAD, 240, 'focus moving to the panel p2'));
    const relocked = lockOf(r[again]!, 'after the next press');
    if (relocked.held?.control !== 'moves' || relocked.held.panel !== 'p1') failures.push(`after the next press in p1 the pointer is ${heldText(relocked)}, want locked to moves in p1`);
    const next = looks.filter((e) => e.step >= 250);
    const l = next[0] ? lookOf(next[0]) : null;
    if (next.length !== 1 || !l || l.dx !== 48 || l.dy !== 0) failures.push(`after the next press, the motion (3, 0) px on step 250 writes ${looksText(next)}, want the look entry (48, 0)`);
    none(failures, 'focus moving to another panel while the pointer is locked');
  }, TIMEOUT);

  it(`${AC} the piece's window losing activation releases it, and so does an ask; after each release, motion writes no look entry`, () => {
    const failures: string[] = [];
    const causes: [string, string, JsonObject][] = [
      ['activation', 'the window losing activation', { call: 'activate', window: null }],
      ['ask', 'an ask', { call: 'ask', panel: 'p1', session: SESSION, words: 'Which wall should the door go on?', pointer: [240, 200] }],
    ];
    for (const [cause, what, call] of causes) {
      const evidence = temp();
      const { s, shown } = lockAndLook(evidence);
      const release = s.call(call, atStep(RELEASE));
      const after = s.lock(atStep(RELEASE + 1));
      s.motion([2, 0], atStep(DEAD + 0.5));
      const track = s.track(D, atStep(240));
      const r = play(evidence, s, `the look piece locked before ${what}`);
      presented(r[shown]!, 'the look piece');
      expect(r[release]!['code'], `${what} is taken: ${show(r[release], 400)}`).toBeUndefined();
      const looks = looksOn(trackOf(r[track]!, 'the track').entries, 'moves');
      failures.push(...liveFailures(looks).map((f) => `${what}: ${f}`));
      failures.push(...releaseFailures(lockOf(r[after]!, `after ${what}`), cause, s.atOf(release), what));
      failures.push(...deadFailures(looks, DEAD, 240, what));
    }
    none(failures, 'the window losing activation, and an ask, while the pointer is locked');
  }, TIMEOUT);

  it(`${AC} a synthetic press from another process, without a serial, doesn't lock`, () => {
    const evidence = temp();
    const { s, shown } = lockAndLook(evidence, { source: 'synthetic' });
    const after = s.lock(atStep(RELEASE));
    s.click(CENTRE, atStep(240));
    const real = s.lock();
    s.motion([0, 0], atStep(245));
    s.motion([1, 0], atStep(250.5));
    const track = s.track(D, atStep(260));
    const r = play(evidence, s, 'the look piece with a synthetic press, then a hardware press');
    presented(r[shown]!, 'the look piece');
    const looks = looksOn(trackOf(r[track]!, 'the track').entries, 'moves');
    const failures: string[] = [];
    const state = lockOf(r[after]!, 'after the synthetic press');
    if (state.held || state.transcript.length) failures.push(`after the synthetic press the pointer is ${heldText(state)} (transcript: ${transcriptText(state)}), want no lock`);
    failures.push(...deadFailures(looks, LOCK, 240, 'the synthetic press'));
    const locked = lockOf(r[real]!, 'after the hardware press');
    if (locked.held?.control !== 'moves') failures.push(`after the hardware press the pointer is ${heldText(locked)}, want locked to moves`);
    const next = looks.filter((e) => e.step >= 250);
    const l = next[0] ? lookOf(next[0]) : null;
    if (next.length !== 1 || !l || l.dx !== 16 || l.dy !== 0) failures.push(`after the hardware press, the motion (1, 0) px on step 250 writes ${looksText(next)}, want the look entry (16, 0)`);
    none(failures, 'a synthetic press');
  }, TIMEOUT);
});
