import { BEHIND_NET, FLICKS, RULES, ballAt, type Vec3 } from './game.ts';
import { BALL_PATH, KEEPER_PATH, same, show, type Answer, type Replayed, type Row } from './helpers.ts';

const LEVEL_STEP_FLICKS = FLICKS / 60;
const REPLAY_STEP_FLICKS = FLICKS / 120;
export const HELD_AT = 660;
export const FRAMES = 480;
export const SEVEN_SECONDS = 7 * FLICKS;

interface Shown { start: number; rows: Row[] }
export function replaysIn(rows: readonly Row[]): Shown[] {
  const shown: Shown[] = [];
  rows.forEach((row, i) => {
    if (!(row.replay >= 0)) return;
    const last = shown.at(-1);
    if (last && last.start + last.rows.length === i) last.rows.push(row); else shown.push({ start: i, rows: [row] });
  });
  return shown;
}
export const levelStepOf = (row: Row | undefined): number | undefined => row?.values?.[`${RULES}.clock`]?.[0];
const TENTH_OF_A_MILLIMETRE = 1e-4;
export const near = (a: readonly number[] | undefined, b: readonly number[]): boolean => a?.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= TENTH_OF_A_MILLIMETRE);
const ballOf = (row: Row | undefined): Vec3 | undefined => row?.replayed?.values[BALL_PATH];
export const showsBallAt = (row: Row, at: Vec3): boolean => near(ballOf(row), at);
const frameOf = (row: Row, i: number): string => `the replay's frame ${i}, shell step ${row.step}`;

export function bakeFailures({ rows }: Shown, from = SEVEN_SECONDS): string[] {
  return rows.flatMap((row, i) => {
    const t = from + i * REPLAY_STEP_FLICKS;
    const due = ballAt(Math.floor(t / LEVEL_STEP_FLICKS));
    return showsBallAt(row, due) ? [] : [`${frameOf(row, i)}: the ball is at ${show(ballOf(row))} m, and the level's bake has it at ${show(due)} m at level time ${t / FLICKS} s`];
  });
}

interface Due { frames: number; from?: number; skipped?: boolean }
export function replayFailures(all: readonly Row[], shown: Shown | undefined, { frames, from = SEVEN_SECONDS, skipped = false }: Due): string[] {
  if (!shown) return ['no row shows a replay'];
  const { start, rows } = shown;
  const [opened, ended] = [all[start - 1], all[start + rows.length]];
  const resumed = skipped ? all[start + rows.length + 1] : ended;
  const on = (row: Row | undefined, step: number, what: string): string[] => (row && levelStepOf(row) === step && row.screen === null && row.replay === -1 && !row.replayed ? []
    : [`${what} the level is at its step ${show(levelStepOf(row))}, not ${step}, or a replay still shows: screen ${show(row?.screen)}, replay ${show(row?.replay)}, replayed ${show(row?.replayed)}`]);
  return [
    ...(rows.length === frames ? [] : [`the replay shows for ${rows.length} shell steps, not ${frames}`]),
    ...on(opened, HELD_AT, 'on the shell step before the replay'),
    ...rows.flatMap((row, i) => {
      const t = from + i * REPLAY_STEP_FLICKS;
      return [
        ...(row.screen === 'replay' && row.level === 0 && row.replay === 0 ? [] : [`${frameOf(row, i)}: the screen is ${show(row.screen)} over level ${row.level}, replay ${row.replay}`]),
        ...(levelStepOf(row) === HELD_AT ? [] : [`${frameOf(row, i)}: the level has run its step ${show(levelStepOf(row))}, and the shell holds it at ${HELD_AT}`]),
        ...(row.replayed?.t === t ? [] : [`${frameOf(row, i)}: it draws level time ${show(row.replayed?.t)}, not ${t}, in flicks`]),
        ...(row.replayed?.camera === 'behind_net' ? [] : [`${frameOf(row, i)}: it draws through ${show(row.replayed?.camera)}, not behind_net`]),
      ];
    }),
    ...bakeFailures(shown, from),
    ...(skipped ? on(ended, HELD_AT, 'on the shell step of the press') : []),
    ...on(resumed, HELD_AT + 1, 'on the shell step after the replay'),
  ];
}
export const poseFailures = ({ rows }: Shown): string[] => rows.flatMap((row, i) => (near(row.replayed?.pose?.position, BEHIND_NET.position) && near(row.replayed?.pose?.target, BEHIND_NET.target) ? []
  : [`${frameOf(row, i)}: the camera is at ${show(row.replayed?.pose)}, not where behind_net stands`]));

const sameDrawing = (a: Replayed | null, b: Replayed | null): boolean => a !== null && b !== null && a.t === b.t && a.camera === b.camera
  && [BALL_PATH, KEEPER_PATH].every((path) => near(a.values[path], b.values[path] ?? [])) && near(a.pose.position, b.pose.position) && near(a.pose.target, b.pose.target) && a.pose.fov === b.pose.fov;
export const seekFailures = (sought: readonly Row[], played: readonly Row[]): string[] => sought.flatMap((row, i) => {
  const due = played[i]!;
  return row.step === due.step && row.hash === due.hash && sameDrawing(row.replayed, due.replayed) ? [] : [`a seek to shell step ${due.step} draws ${show(row.replayed)} at step ${row.step}, and playing to it draws ${show(due.replayed)}`];
});

export const levelHashes = (rows: readonly Row[]): Map<number, string> => {
  const first = new Map<number, string>();
  for (const row of rows) if (row.level === 0 && !first.has(row.level_step)) first.set(row.level_step, row.hash);
  return first;
};
export function unchangedFailures(played: Answer, without: Answer, to: number): string[] {
  const [a, b] = [levelHashes(played.rows), levelHashes(without.rows)];
  return [
    ...Array.from({ length: to }, (_, k) => k + 1).filter((k) => a.get(k) === undefined || a.get(k) !== b.get(k)).map((k) => `level step ${k} hashes to ${show(a.get(k))} with the replays and ${show(b.get(k))} without them`),
    ...(same(played.levelTracks, without.levelTracks) ? [] : [`the level's track is ${show(played.levelTracks)} with the replays and ${show(without.levelTracks)} without them`]),
  ];
}
