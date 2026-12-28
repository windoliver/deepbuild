import { show, type JsonValue } from '../945/helpers.ts';

export const countOf = (value: JsonValue | undefined): number | null =>
  typeof value === 'number' ? value : Array.isArray(value) && value.length === 1 && typeof value[0] === 'number' ? value[0] : null;

export interface PlayerWon { drop: string; want: number; player: JsonValue | undefined }

export function playerWonFailures(reads: readonly PlayerWon[]): string[] {
  return reads.flatMap(({ drop, want, player }) => (countOf(player) === want ? [] : [
    `the drop from ${drop}: one second in, probe().values["game.won"] is ${show(player ?? null, 200)} in the web player, the issue's ${want}`,
  ]));
}

export interface FramedWon { drop: string; want: number; frame: JsonValue | undefined; logic: JsonValue | undefined }

export function framedWonFailures(reads: readonly FramedWon[]): string[] {
  return reads.flatMap(({ drop, want, frame, logic }) => [
    ...(countOf(frame) === want ? [] : [`the drop from ${drop}: the app's frame at 1 s reads game.won ${show(frame ?? null, 200)}, the issue's ${want}`]),
    ...(countOf(frame) !== null && countOf(frame) === countOf(logic) ? [] : [`the drop from ${drop}: the app's frame at 1 s reads game.won ${show(frame ?? null, 200)}, the app's logic call ${show(logic ?? null, 200)} at step 60`]),
  ]);
}

export interface PlayedBricks { step: number; player: JsonValue | undefined; app: JsonValue | undefined }

export function bricksFailures(reads: readonly PlayedBricks[]): string[] {
  return reads.flatMap(({ step, player, app }) => (countOf(app) !== null && countOf(player) === countOf(app) ? [] : [
    `physics_04_breakout at step ${step}: probe().values["game.bricks"] is ${show(player ?? null, 200)} in the web player, game.bricks ${show(app ?? null, 200)} in the app's logic call`,
  ]));
}
