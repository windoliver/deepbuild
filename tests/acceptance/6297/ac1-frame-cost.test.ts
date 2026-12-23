import { describe, expect, it } from 'vitest';
import { TIMEOUT, decodePng, none, prebuild, sha256, useTemp } from '../535/helpers.ts';
import { AC, exportLast, type Export, type Status } from './helpers.ts';
import { LONG_S, SHORT_S, vehiclesMisdrawn } from './traffic.ts';

prebuild(['full']);
const temp = useTemp();
const LIMIT = 1.2;
const ROUNDS = 2;
const FEW = 1;
const MANY = 61;

interface Round { long: number; short: number; drawn: { long: Export; short: Export } }
function round(): Round {
  const [longFew, shortFew, long, short] = [exportLast(FEW, LONG_S, temp), exportLast(FEW, SHORT_S, temp), exportLast(MANY, LONG_S, temp), exportLast(MANY, SHORT_S, temp)];
  return { long: (long.cpu - longFew.cpu) / (MANY - FEW), short: (short.cpu - shortFew.cpu) / (MANY - FEW), drawn: { long, short } };
}
function judge(rounds: Round[]): Status {
  if (rounds.some((r) => r.long <= 0 || r.short <= 0)) return 'INCONCLUSIVE';
  const within = rounds.map((r) => r.long <= LIMIT * r.short);
  return within.every(Boolean) ? 'PASS' : within.some(Boolean) ? 'INCONCLUSIVE' : 'FAIL';
}
const told = (rounds: Round[]): string => rounds.map((r) => `${r.long.toFixed(3)} s a frame at ${LONG_S} s, ${r.short.toFixed(3)} s at ${SHORT_S} s, ${(r.long / r.short).toFixed(2)} times`).join('; ');

describe(`${AC[1]} a frame's CPU time doesn't grow with the piece`, () => {
  it(`${AC[1]} a frame of the ${LONG_S} s piece takes at most ${LIMIT} times the CPU time of the same frame of the piece cut to ${SHORT_S} s`, () => {
    const rounds = Array.from({ length: ROUNDS }, round);
    const { long, short } = rounds[0]!.drawn;
    expect(long.frames.map((f) => sha256(f.png)), 'both pieces draw the same frames').toEqual(short.frames.map((f) => sha256(f.png)));
    none([long.frames[0]!, long.frames.at(-1)!].flatMap((f) => vehiclesMisdrawn(decodePng(f.png), f.step)), 'each vehicle is drawn where its arrays put it at the frame\'s step');
    console.log(`${AC[1]} ${told(rounds)}`);
    expect(judge(rounds), told(rounds)).toBe('PASS');
  }, TIMEOUT);
});
