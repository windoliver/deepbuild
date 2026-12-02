import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOC, ID, REPO, Script, TIMEOUT, arr, atSeconds, caught, criterion, fmt, isActionEntry, isObject, isPress, isRelease, listed, load, none, num, obj, prebuild, presented,
  putEvidence, runInput, runShow, scenario, show, trackOf, useTemp, validateBudgets, type Entry, type JsonObject, type JsonValue,
} from './helpers.ts';
import { TAG, WALK, walkPiece } from './fixtures.ts';

const CRITERION = "Budgets, on the reference Mac in the local preflight, compared with the merge base: a recorded 180 s play of the walk fixture writes exactly two action entries per hold, where a planted key repeat standing in for holds writes one each step and fails, naming the action; the track's bytes and the step time with releases are recorded as readings that decide nothing";
const AC = criterion(7, CRITERION);

prebuild('deep-show', 'deep-input');
const temp = useTemp();

const TASK = { id: 'canvas-held-input', targets: { entries_per_hold: 2 } };
const PLAY_SECONDS = 180;
const EVERY = 3;
const HOLD = 1;
const HOLDS = Array.from({ length: PLAY_SECONDS / EVERY }, (_, k) => ({ from: EVERY * k + 1, to: EVERY * k + 1 + HOLD }));
const PLANTED = 'actions_repeat_for_holds';
const TIMED_HOLDS = 10;
const SPAN = `${PLAY_SECONDS + 10}s`;

const keyOps = (): JsonObject[] => HOLDS.flatMap((h) => [
  { op: 'key', code: 'KeyW', key: 'w', phase: 'down', t: atSeconds(h.from) },
  { op: 'key', code: 'KeyW', key: 'w', phase: 'up', t: atSeconds(h.to) },
]);

function holdFailures(track: Entry[], what: string): string[] {
  const failures: string[] = [];
  const actions = track.filter((e) => e.control === 'moves' && isActionEntry(e));
  for (const h of HOLDS) {
    const during = actions.filter((e) => e.t >= atSeconds(h.from) && e.t <= atSeconds(h.to));
    if (during.length !== 2 || !isPress(during[0]!, WALK) || !isRelease(during[1]!, WALK)) {
      failures.push(`${what}: the action walk writes ${during.length} action entries for the hold from ${h.from} s to ${h.to} s (${listed(during.slice(0, 4))}${during.length > 4 ? '; …' : ''}), want exactly two: its press and its release`);
    }
  }
  const outside = actions.filter((e) => !HOLDS.some((h) => e.t >= atSeconds(h.from) && e.t <= atSeconds(h.to)));
  if (outside.length) failures.push(`${what}: the action walk writes ${outside.length} entries between holds, first ${listed(outside.slice(0, 1))}`);
  return failures;
}

function play(planted?: string): Entry[] {
  const { document } = walkPiece(SPAN);
  const ops = [...keyOps(), { op: 'advance', t: atSeconds(PLAY_SECONDS) }];
  return runInput(document, [60], ops, `a recorded ${PLAY_SECONDS} s play of the walk fixture, ${HOLDS.length} holds of ${HOLD} s`, planted)[0]!.track;
}

describe(`${AC} the held input's budgets`, () => {
  it(`${AC} a recorded 180 s play of the walk fixture writes exactly two action entries per hold`, () => {
    none(holdFailures(play(), 'the 180 s play'), `the entries of ${HOLDS.length} holds`);
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a key repeat standing in for holds writes one each step and fails, naming the action`, () => {
    const track = play(PLANTED);
    caught(holdFailures(track, `planted ${PLANTED}`), /the action walk writes \d+ action entries for the hold from 1 s to 2 s/, `planted ${PLANTED}`);
    expect(track.filter((e) => e.control === 'moves').length, `planted ${PLANTED} writes one entry each step of each hold`).toBeGreaterThanOrEqual(HOLDS.length * HOLD * 60);
  }, TIMEOUT);

  it(`${AC} the task is in budgets.json against the merge base, and the track's bytes and the step time with releases are recorded as readings that decide nothing`, async () => {
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as JsonObject;
    const task = arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === TASK.id);
    expect(task, `benchmarks/budgets.json has the task ${TASK.id} (README: What the implementer adds)`).toBeDefined();
    expect(task!['targets'], `${TASK.id} holds this criterion's count`).toEqual(TASK.targets);
    expect(task!['margin'], `${TASK.id} compares with the merge base at the lane's margin`).toBe(0.5);
    expect(task!['criteria'], `${TASK.id} names this criterion`).toContain(ID[7]);
    expect(String(task!['initialReason']), `${TASK.id} says why, naming #291`).toMatch(/#291\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = spawnSync('git', ['show', `${mergeBase.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    await expect(validateBudgets(current, JSON.parse(base.stdout) as JsonObject), 'the lane\'s validator accepts budgets.json against the merge base\'s').resolves.toBeUndefined();

    const evidence = temp();
    const { document, programs } = walkPiece(SPAN);
    for (const p of programs) putEvidence(evidence, p.bytes);
    const s = new Script();
    const shown = s.present(DOC(1), document);
    for (const h of HOLDS) { s.key('KeyW', 'down', atSeconds(h.from)); s.key('KeyW', 'up', atSeconds(h.to)); }
    const held = s.track(DOC(1), atSeconds(PLAY_SECONDS));
    const logic = s.logic(DOC(1), TIMED_HOLDS * EVERY * 60, { timings: true });
    const r = runShow(scenario(evidence, [{ doc: DOC(1) }], s.calls), `the ${PLAY_SECONDS} s play of the walk fixture in the app, its first ${TIMED_HOLDS} holds read by its logic, timed`, 'reports each logic step\'s read-region fill time with `timings: true` (#543\'s fill_ns)');
    presented(r[shown]!, 'the walk fixture');
    const track = trackOf(r[held]!, 'the track of the play');
    none(holdFailures(track.entries, 'the 180 s play in the app'), 'the play the readings are taken on');
    const bytes = Buffer.byteLength(JSON.stringify(track.raw));
    const steps = arr(obj(r[logic]!, 'the logic reply')['steps'], 'the logic run\'s steps').filter(isObject);
    const readOf = (st: JsonObject): JsonValue | undefined => obj(st['arrays'], `step ${String(st['step'])}: arrays`)['rules.read'];
    const releasing = steps.filter((st) => String(readOf(st)).startsWith(`${TAG.release},`));
    expect(releasing.length, `the logic run reads the first ${TIMED_HOLDS} releases, at steps ${releasing.map((st) => String(st['step'])).join(', ') || 'none'}`).toBe(TIMED_HOLDS);
    const stepNs = releasing.map((st) => num(st['fill_ns'], `step ${String(st['step'])}: fill_ns, the time that step took to lay its entries out in the read region (${show(Object.keys(st))})`));
    const median = [...stepNs].sort((a, b) => a - b)[Math.floor(stepNs.length / 2)]!;
    expect(bytes > 0 && median > 0, 'both readings are taken').toBe(true);
    console.log(`${ID[7]} readings that decide nothing (load ${fmt(load())}): the track of the ${PLAY_SECONDS} s play holds ${track.entries.length} entries, ${bytes} B as the track call gives them; a logic step that reads a release lays its entries out in ${fmt(median / 1000)} µs (median of ${stepNs.length}, debug build)`);
  }, TIMEOUT);
});
