import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import { show } from '../549/helpers.ts';
import { client, seated, type Client, type Relay } from '../281/helpers.ts';
import type { JsonObject } from '../309/helpers.ts';

export const AC = {
  1: 'AC1 #4420.bddade47',
  2: 'AC2 #4420.bc31acb0',
  3: 'AC3 #4420.916a2261',
  4: 'AC4 #4420.9c6f98e9',
  5: 'AC5 #4420.e47e8b8a',
} as const;

export interface Seat { c: Client; seat: number }

export async function startedMatch(relay: Relay, ca: string, match: string, players: number, what: string, o: { keepFrames?: boolean } = {}): Promise<Seat[]> {
  const cs = await Promise.all(Array.from({ length: players }, () => client(relay.host, ca, o)));
  const seats: Seat[] = [];
  for (const [i, c] of cs.entries()) seats.push({ c, seat: await seated(c, match, players, i === 0, what) });
  for (const s of seats) expect(await s.c.control('start', 30_000), `${what}: the relay starts the ${players}-seat match ${match}; seat ${s.seat} heard ${show(s.c.controls, 300)}`).not.toBeNull();
  return seats;
}

export const closedNaming = (c: Client, player: number): JsonObject | undefined => c.controls
  .map((m) => m['closed'])
  .find((x): x is JsonObject => typeof x === 'object' && x !== null && !Array.isArray(x) && x['player'] === player);

export const pause = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });

export function cpuSecondsOf(pid: number): number {
  const proc = `/proc/${pid}/stat`;
  if (existsSync(proc)) {
    const fields = readFileSync(proc, 'utf8').split(') ')[1]!.split(' ');
    const ticks = spawnSync('getconf', ['CLK_TCK'], { encoding: 'utf8' });
    return (Number(fields[11]) + Number(fields[12])) / Number((ticks.stdout ?? '').trim() || 100);
  }
  const r = spawnSync('ps', ['-o', 'time=', '-p', String(pid)], { encoding: 'utf8' });
  const text = (r.stdout ?? '').trim();
  if (r.status !== 0 || !/^[\d:.-]+$/.test(text)) throw Error(`ps could not read the CPU time of pid ${pid}: "${text}" ${(r.stderr ?? '').trim()}`);
  const [days, clock] = text.includes('-') ? [Number(text.split('-')[0]), text.split('-')[1]!] : [0, text];
  return days * 86_400 + clock.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}
