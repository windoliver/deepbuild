import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RATE, WHEEL_NAMES, ask, inconclusive, isObject, none, prebuild, statesOf, useTemp, vehiclesOf, type JsonObject } from '../251/helpers.ts';
import { cleanBuilds, sha256 } from '../524/helpers.ts';
import { filmed, unreadable } from './film.ts';
import { BRAKED, FPS, LOCKED_BY, TAKES, alongGround, bakeOf, filmOf, spinRates, trackOf, travelled, worldOf, type Film, type Take } from './scenes.ts';

prebuild();
cleanBuilds();
const temp = useTemp();

const CRITERION = '#5985.6ed24aab';
const MOST_BYTES = 8_000_000;
const HALF_AN_HOUR = 1_800_000;
const STILL = 0.01;
const ROLLING = 1;

function staged(take: Take, reply: JsonObject): Film {
  const states = statesOf(reply, 'car', take.steps + 1, take.name);
  const wheels = vehiclesOf(reply, 'car', take.steps + 1, take.name);
  const speed = alongGround(states[BRAKED]!);
  expect(Math.abs(speed - take.speed), `${take.name}: the car rolls at ${take.speed} m/s when the brake goes on, reads ${speed.toFixed(3)}`).toBeLessThan(0.02 * take.speed);
  const [before, locked] = [spinRates(wheels[BRAKED]!), spinRates(wheels[LOCKED_BY]!)];
  none(WHEEL_NAMES.filter((n) => Math.abs(before[n]) < ROLLING).map((n) => `${take.name}: wheel ${n} doesn't roll before the brake, its spin rate ${before[n]}`), 'each wheel rolls before the brake goes on');
  none(WHEEL_NAMES.flatMap((n) => {
    const rate = Math.abs(locked[n]);
    const right = take.locks.includes(n) ? rate <= STILL : rate >= ROLLING;
    return right ? [] : [`${take.name}: wheel ${n} ${take.locks.includes(n) ? 'turns' : 'is locked'} at step ${LOCKED_BY}, its spin rate ${locked[n]}`];
  }), `${take.what} locks ${take.locks.join(', ')} and no other wheel`);
  expect(alongGround(states[LOCKED_BY]!), `${take.name}: the car still slides at step ${LOCKED_BY}`).toBeGreaterThan(take.speed / 2);
  const film = filmOf(states);
  expect(film, `${take.name}: the car comes to rest within ${take.steps} steps, so the recording can show it stopped`).not.toBeNull();
  return film!;
}

function taste(shown: Record<string, string>): void {
  const listed = Object.entries(shown).map(([name, hash]) => `  ${name}  ${hash}`).join('\n');
  const path = process.env['DEEPBUILD_TASTE_5985'];
  if (!path || !existsSync(path)) inconclusive(`${CRITERION} has no taste call on these recordings:\n${listed}\nRecord one in the file DEEPBUILD_TASTE_5985 names`);
  const call = JSON.parse(readFileSync(path, 'utf8')) as JsonObject;
  const maker = isObject(call['maker']) ? call['maker'] : {};
  const madeBySomeone = (typeof maker['person'] === 'string' && maker['person'].trim() !== '') || (isObject(maker['agent']) && 'model' in maker['agent'] && 'session' in maker['agent']);
  const recordings = JSON.stringify(Object.entries(isObject(call['recordings']) ? call['recordings'] : {}).sort());
  const onThese = call['criterion'] === CRITERION && typeof call['who'] === 'string' && !Number.isNaN(Date.parse(String(call['when']))) && recordings === JSON.stringify(Object.entries(shown).sort());
  if (!madeBySomeone || !onThese) inconclusive(`${CRITERION}'s taste call at ${path} isn't a person's or an agent's on exactly these recordings:\n${listed}`);
  expect(call['verdict'], `${CRITERION}: ${String(call['who'])}'s taste call on these recordings`).toBe('looks_right');
}

describe(`${CRITERION} one taste call on recordings of the handbrake turn, the lockup and the lockup on the ice floor`, () => {
  it(`${CRITERION} each recording, from the renderer's own frames, shows the car from rolling free until it has stopped, and the recorded taste call on exactly those recordings says they look right`, () => {
    const stage = TAKES.map((take) => ({ take, world: worldOf(take), track: trackOf(take) }));
    const replies = ask(stage.map(({ take, world, track }) => bakeOf(take, world, track)));
    const films = TAKES.map((take, i) => staged(take, replies[i]!));
    if (process.platform !== 'darwin') inconclusive(`the renderer draws its frames on macOS's Metal device; this is ${process.platform}`);

    const keep = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5985-redraft-ac8a');
    mkdirSync(keep, { recursive: true });
    const shown: Record<string, string> = {};
    let bytes = 0;
    stage.forEach(({ take, world, track }, i) => {
      const film = films[i]!;
      const recording = filmed(temp(), take, { film, world, track });
      none(unreadable(take, film, recording.seen), `${take.name}: the car is whole, in its place, apart from the floor and moving against it in every frame`);
      const file = `${take.name}.apng`;
      writeFileSync(join(keep, file), recording.bytes);
      shown[file] = sha256(recording.bytes);
      bytes += recording.bytes.length;
      const [braked, stopped] = [film.states[BRAKED]!, film.states[film.stopped]!];
      console.log(`${CRITERION}: for the taste call: ${join(keep, file)}  ${shown[file]}\n  ${take.what}: ${film.frames} frames at ${FPS} a second, ${recording.bytes.length} bytes; braked at ${alongGround(braked).toFixed(2)} m/s, at rest ${((film.stopped - BRAKED) / RATE).toFixed(2)} s and ${travelled(braked, stopped).toFixed(2)} m on`);
    });
    expect(bytes, 'the three recordings together, bytes').toBeLessThan(MOST_BYTES);
    taste(shown);
  }, HALF_AN_HOUR);
});
