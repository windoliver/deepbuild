import { describe, expect, it } from 'vitest';
import { BALL_IN_THE_NET, GOAL_KIND, KEYS, REPLAY, RULES, controlOf, replayOf, type Obj } from './game.ts';
import { AC, DEVICES, PLANT, Replica, TIMEOUT, checkOn, failsNaming, game, gameWith, none, once, passed, replica, show } from './helpers.ts';
import { FRAMES, HELD_AT, bakeFailures, levelHashes, levelStepOf, poseFailures, replayFailures, replaysIn, seekFailures, showsBallAt, unchangedFailures } from './judges.ts';

const RESUMED_AT = [String(HELD_AT + 1), String(HELD_AT + 2)];
const TWO_SECONDS_IN = 120;
const checkClean = once(async () => checkOn(await replica()));

describe('instant replays in the game shell', () => {
  it(`${AC[1]} a goal at level step 600 holds the level at step 660, draws it for 480 shell steps through behind_net at level time 7.0 s + i ÷ 120 s with the ball where the level's bake has it, and the level runs step 661 at the next shell step`, async () => {
    const { rows } = await (await replica()).replay(game(), { to: 720 }, 'the goal and its replay');
    const replays = replaysIn(rows);
    expect(replays.length, 'one goal shows one replay').toBe(1);
    none(replayFailures(rows, replays[0], { frames: FRAMES }), 'the replay, row by row');
    none(poseFailures(replays[0]!), 'the replay seen through behind_net');
    const last = replays[0]!.rows.at(-1)!;
    expect(showsBallAt(last, BALL_IN_THE_NET), `the level is held with the ball at rest on the ground, touching the net's cords at ${show(BALL_IN_THE_NET)} m: ${show(last.replayed)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[1]} a planted shell that steps the level under the replay has run level step 1140 when the replay ends, and fails shell.replay naming the first level step that differs`, async () => {
    const planted = await Replica.start(PLANT.steps_level);
    const [shown] = replaysIn((await planted.replay(game(), { to: 1200 }, 'the planted shell')).rows);
    expect(levelStepOf(shown?.rows.at(-1)), 'the level step run when the replay ends').toBe(1140);
    passed(await (await checkClean())({ to: 720 }), 'the unplanted shell');
    const { failures } = await (await checkOn(planted))({ to: 720 });
    failsNaming(failures, [['shell.replay'], RESUMED_AT], 'the shell that steps the level under the replay');
  }, TIMEOUT);

  const twoGoals = { to: 3600, actions: { kick: [420, 1800] }, during: { kick: [60] } };
  it(`${AC[2]} the replay journey plays the level to step 3,600 with its replays and without them on the same full-state hash at every level step and the same level track, and a key pressed during a replay writes nothing to that track`, async () => {
    const played = await (await replica()).replay(game(), twoGoals, 'the level with its replays');
    const without = await (await replica()).replay(game(), { ...twoGoals, without: true }, 'the level without them');
    expect([replaysIn(played.rows).map((r) => r.rows.length), replaysIn(without.rows).length], 'the two goals show their replays, and none without them').toEqual([[FRAMES, FRAMES], 0]);
    none(unchangedFailures(played, without, twoGoals.to), 'the level with its replays against the level without them');
    const kicks = played.levelTracks.flatMap((t) => t['entries'] as Obj[]).filter((e) => e['control'] === controlOf('kick'));
    expect(kicks.length, 'the level\'s track holds the two kicks pressed in the level').toBe(2);
    passed(await (await checkClean())(twoGoals), 'the fixture game');
  }, TIMEOUT);

  it(`${AC[2]} a planted shell that writes a key pressed during the replay to the level's track fails, naming the entry`, async () => {
    const planted = await checkOn(await Replica.start(PLANT.keys_reach_level));
    const { failures } = await planted({ to: 720, during: { kick: [60] } });
    failsNaming(failures, [['shell.replay'], ['kick', controlOf('kick'), KEYS.kick]], 'the shell that lets the replay\'s keys reach the level');
  }, TIMEOUT);

  it(`${AC[3]} a confirm press 2.0 s into the replay ends it on that shell step and the level runs step 661 at the next, back does the same, and by keys, a pad and touches the journey ends on one full-state hash`, async () => {
    const ends: (string | undefined)[] = [];
    for (const device of DEVICES) {
      for (const press of ['confirm', 'back']) {
        const { rows } = await (await replica()).replay(game(), { to: 720, device, during: { [press]: [TWO_SECONDS_IN] } }, `${press} by ${device}`);
        none(replayFailures(rows, replaysIn(rows)[0], { frames: TWO_SECONDS_IN, skipped: true }), `the replay skipped with ${press} by ${device}`);
        ends.push(levelHashes(rows).get(720));
      }
    }
    expect([ends.every(Boolean), new Set(ends).size], `the six journeys end on one full-state hash: ${show(ends)}`).toEqual([true, 1]);
    passed(await (await checkClean())({ to: 720, during: { confirm: [TWO_SECONDS_IN] } }, DEVICES), 'the skip by three devices');
  }, TIMEOUT);

  it(`${AC[3]} a planted shell that ignores the skip runs the full 8 s and fails, naming the press`, async () => {
    const planted = await Replica.start(PLANT.ignores_skip);
    const skipped = { to: 720, during: { confirm: [TWO_SECONDS_IN] } };
    const [shown] = replaysIn((await planted.replay(game(), skipped, 'the planted shell')).rows);
    expect(shown?.rows.length, 'the shell steps the planted replay shows for').toBe(FRAMES);
    const { failures } = await (await checkOn(planted))(skipped);
    failsNaming(failures, [['shell.replay'], ['confirm']], 'the shell that ignores the skip');
  }, TIMEOUT);

  const orbiting = once(() => gameWith(replayOf({ move: 'orbit' })));
  it(`${AC[4]} seeking to 20 shell times inside the replay draws the ball and the camera where playing to them does, and seeking past it equals playing`, async () => {
    const { rows } = await (await replica()).replay(orbiting(), { to: 720 }, 'the replay played');
    const [shown] = replaysIn(rows);
    none(replayFailures(rows, shown, { frames: FRAMES }), 'the orbiting replay, row by row');
    const inside = Array.from({ length: 20 }, (_, k) => shown!.rows[(7 + 97 * k) % FRAMES]!);
    expect(new Set(inside.map((row) => show(row.replayed!.pose))).size, 'the camera orbits, so 20 frames draw 20 poses').toBe(20);
    const past = rows[shown!.start + FRAMES + 40]!;
    const { sought } = await (await replica()).replay(orbiting(), { to: 720, seek: [...inside, past].map((row) => row.step) }, 'the same replay sought');
    expect(sought.length, 'each seek answers the row it lands on').toBe(21);
    none(seekFailures(sought.slice(0, 20), inside), 'the seeks inside the replay');
    expect(sought[20], 'the row past the replay, sought and played').toEqual(past);
  }, TIMEOUT);

  it(`${AC[4]} a planted shell that draws the replay from the level's held state shows the ball at rest in the net on every replayed frame and fails, naming the frame`, async () => {
    const [shown] = replaysIn((await (await Replica.start(PLANT.draws_held_state)).replay(orbiting(), { to: 720 }, 'the planted shell')).rows);
    expect(shown?.rows.filter((row) => showsBallAt(row, BALL_IN_THE_NET)).length, 'the replayed frames that show the ball at rest in the net').toBe(FRAMES);
    failsNaming(bakeFailures(shown!), [['frame 0']], 'the shell that draws the held state');
  }, TIMEOUT);

  it(`${AC[6]} a second goal at level step 640 starts no replay, and a replay with before: 20 s starts at level step 0`, async () => {
    const again = await (await replica()).replay(game(), { to: 1300, actions: { kick: [420], tap_in: [640] } }, 'a goal inside the first one\'s span');
    const replays = replaysIn(again.rows);
    expect(replays.length, 'the two goals show one replay').toBe(1);
    none(replayFailures(again.rows, replays[0], { frames: FRAMES }), 'the first goal\'s replay');
    const long = await (await replica()).replay(gameWith(replayOf({ before: 20 })), { to: 720 }, 'a replay that reaches past step 0');
    none(replayFailures(long.rows, replaysIn(long.rows)[0], { frames: 1320, from: 0 }), 'the replay from level step 0');
  }, TIMEOUT);

  it(`${AC[6]} an on naming a kind the level's logic doesn't emit is refused with occurrence.undeclared, and a rate above 1 is refused, naming the replay`, async () => {
    const refusal = async (what: string, ...replays: Obj[]): Promise<[number, Obj | null]> => {
      const { rows, refused } = await (await replica()).shell(gameWith(...replays), { journey: 'inputs', inputs: [], steps: 1 }, what);
      return [rows.length, refused];
    };
    const undeclared = `${RULES}.own_goal`;
    const [undeclaredRows, unknown] = await refusal('a replay of an undeclared kind', replayOf({ on: { kind: undeclared } }));
    expect([undeclaredRows, unknown?.['code']], `a replay on ${undeclared}, where the rules emit ${GOAL_KIND}, is refused and plays no step: ${show(unknown)}`).toEqual([0, 'occurrence.undeclared']);
    expect(show(unknown), 'the refusal names the kind').toContain('own_goal');
    const [fastRows, fast] = await refusal('a third replay faster than the clock', REPLAY, replayOf({ before: 2 }), replayOf({ rate: [3, 2] }));
    expect([fastRows, fast === null], `a replay at 3/2 is refused and plays no step: ${show(fast)}`).toEqual([0, false]);
    expect(show(fast), 'the refusal names the third replay').toMatch(/replays?[^0-9A-Za-z]{0,3}[23]\b/i);
  }, TIMEOUT);
});
