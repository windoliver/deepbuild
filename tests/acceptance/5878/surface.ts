import { STEP, GO, type JsonObject, type JsonValue } from './fixtures.ts';
import type { Script } from './helpers.ts';
import type { Button } from './web.ts';

const padButton = (slot: number, button: Button, value: 0 | 1): JsonObject => ({ type: 'pad', slot, button, value });
export function padPress(s: Script, slot: number, button: Button, at: number): void {
  s.input(padButton(slot, button, 1), at);
  s.input(padButton(slot, button, 0), at + 0.125);
}
export const padConnected = (slot: number, connected: boolean): JsonObject => ({ type: 'pad', slot, connected });

export const playerOf = (entry: JsonObject): number => Number(entry['player'] ?? 1);
export const stampOf = (entry: JsonObject): number => Math.ceil(Number(entry['t']) / STEP);

export type SeatState = 'joined' | 'absent' | 'back' | 'left';
export interface SeatEntry { player: number; state: string; step: number }
export function seatEntries(track: JsonObject[]): SeatEntry[] {
  return track.flatMap((e) => {
    const seat = e['seat'] as JsonObject | undefined;
    return seat ? [{ player: Number(seat['player']), state: String(seat['state']), step: stampOf(e) }] : [];
  });
}

export interface Press { player: number; step: number }
export const goEntries = (track: JsonObject[]): Press[] =>
  track.filter((e) => e['control'] === 'moves' && (e['value'] as JsonObject)['action'] === GO).map((e) => ({ player: playerOf(e), step: stampOf(e) }));

export const MERGED_BACKEND = 'local_pads_merged';

export interface RunFile { piece: string; track: JsonObject[]; steps: number }
export const runFile = (piece: string, track: JsonObject[], steps: number): RunFile => ({ piece, track, steps });

export const localBots = (...bots: JsonObject[]): JsonValue => ({ local: bots });
