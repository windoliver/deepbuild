import { ASK, SLOTS, THE_HOLDER, UNITS, type Act, type Frame } from './programs.ts';
import { ATTACK, DEFEND, EVENT, type Unit } from './reference.ts';

type P3 = [number, number, number];
export const RADIUS = 0.11;
const parked = (): Unit[] => Array.from({ length: UNITS }, (_, i) => ({ x: i < SLOTS ? -30 : -20, y: -30 + 2 * (i % SLOTS), facing: 0, side: i < SLOTS ? 1 : 2, alive: true }));
export function placed(at: Record<number, Partial<Unit>>): Unit[] {
  return parked().map((u, i) => ({ ...u, ...at[i] }));
}
export const played = (units: Unit[], pos: P3, acts: Act[] = [], vel: P3 = [0, 0, 0]): Frame => ({ ask: ASK.play, units, ball: { pos, vel }, acts });
export const restart = (unit: number): Act => ({ kind: EVENT.restart, unit });
export const touch = (unit: number): Act => ({ kind: EVENT.touch, unit });

export function matchFrames(): Frame[] {
  const turn = (k: number, over: number): number => (2 * Math.PI * k) / over;
  return Array.from({ length: 600 }, (_, k): Frame => {
    const units = parked().map((u, i): Unit => ({
      ...u, x: 48 * Math.sin(turn(k, 600) * (1 + (i % 3)) + i), y: 32 * Math.cos(turn(k, 600) * (1 + (i % 4)) + 2 * i), facing: ((37 * i + 3 * k) % 360) - 180,
    }));
    const near = [units[Math.floor(k / 40) % UNITS]!, units[(Math.floor(k / 40) + 7) % UNITS]!], phase = k % 40;
    if (phase >= 20 && phase < 24) Object.assign(near[1]!, { x: near[0]!.x + 0.5, y: near[0]!.y });
    const acts = [phase === 0 ? [restart(3), restart(14)] : phase === 12 ? [{ kind: EVENT.pass, unit: THE_HOLDER, other: 9 }] : phase === 30 ? [touch(THE_HOLDER)] : []].flat();
    const out = phase >= 34 && Math.floor(k / 40) % 3 === 0;
    const pos: P3 = out ? [53, phase - 36, 0.5] : [near[0]!.x + 0.25, near[0]!.y, RADIUS];
    return { ask: ASK.shape | ASK.mark | ASK.choose | ASK.play, units, ball: { pos, vel: [phase >= 20 && phase < 30 ? 1 : 9, 0, 0] }, phases: k % 2 ? [ATTACK, DEFEND] : [DEFEND, ATTACK], marking: k % 2 ? 1 : 2, chooser: k % UNITS, acts };
  });
}

export const RIVALS = [3, 14] as const, CONTESTS = 16;
const APART = placed({ 2: { x: 0, y: 28 }, 3: { x: -0.8, y: 0, facing: 0 }, 14: { x: 0.8, y: 0, facing: 180 } });
const FAR: P3 = [0, 18, RADIUS], BETWEEN: P3 = [0, 0, RADIUS];
const loose = played(APART, FAR);
const contest = (): Frame[] => [loose, loose, played(APART, BETWEEN), played(APART, BETWEEN), played(APART, FAR, [touch(THE_HOLDER)])];
const CONTEST = contest();
export function contestFrames(late: number): { frames: Frame[]; at: number[] } {
  const lead = [played(APART, FAR, [restart(2)]), played(APART, FAR, [touch(2)]), ...Array<Frame>(late).fill(loose)];
  return { frames: [...lead, ...Array.from({ length: CONTESTS }, contest).flat()], at: Array.from({ length: CONTESTS }, (_, i) => lead.length + CONTEST.length * i + 2) };
}

const FULL_LENGTH = 105 / 2, FULL_WIDTH = 68 / 2;
const CARRIER = 5, DEFENDER = 13;
export function touchlineFrames(): { frames: Frame[]; inPlay: number; out: number } {
  const units = placed({ [CARRIER]: { x: 10, y: 33 } }), at = (past: number): Frame => played(units, [10, FULL_WIDTH + past, RADIUS]);
  const frames = [played(units, [10, 33, RADIUS], [restart(CARRIER)]), at(-0.5), at(0.1), at(0.1), at(0.1), at(0.12), at(0.12)];
  return { frames, inPlay: 2, out: 5 };
}
export function goalLineFrames(last: 'attacker' | 'defender'): Frame[] {
  const units = placed({ [CARRIER]: { x: 48, y: 10 }, [DEFENDER]: { x: 49, y: 10 } }), fast: P3 = [12, 0, 0];
  return [
    played(units, [48, 10, RADIUS], [restart(CARRIER)]),
    played(units, [51.6, 10, RADIUS], [touch(last === 'attacker' ? CARRIER : DEFENDER)], fast),
    played(units, [FULL_LENGTH + 0.05, 10, RADIUS], [], fast),
    played(units, [FULL_LENGTH + 0.25, 10, RADIUS], [], fast),
  ];
}

const PASSER = 9, RECEIVER = 10, SECOND_LAST = 12, KEEPER = 11;
export const PASSED_AT = 2, RECEIVED_AT = 26;
export function throughPassFrames(line: { played: number; arrives: number }): Frame[] {
  const receiver = { x: 30.4, y: 5 }, short = 0.6;
  return Array.from({ length: RECEIVED_AT + 2 }, (_, k): Frame => {
    const units = placed({ [PASSER]: { x: 10, y: 0 }, [RECEIVER]: receiver, [KEEPER]: { x: 50, y: 0 }, [SECOND_LAST]: { x: k < RECEIVED_AT ? line.played : line.arrives, y: -12 } });
    const flown = Math.min(Math.max((k - PASSED_AT) / (RECEIVED_AT - PASSED_AT), 0), 1);
    const acts = k === 0 ? [restart(PASSER)] : k === PASSED_AT ? [{ kind: EVENT.pass, unit: PASSER, other: RECEIVER }] : [];
    return played(units, [10 + flown * (receiver.x - short - 10), flown * receiver.y, RADIUS], acts, flown < 1 ? [15, 3, 0] : [1, 0, 0]);
  });
}
