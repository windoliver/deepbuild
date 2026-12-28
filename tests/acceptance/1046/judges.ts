export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonMap = { [key: string]: Json };

export interface Failure { test: string; message: string }
export interface Result { outcome: string; testsRun: number; failures: Failure[] }
export interface Handed { call: JsonMap; reply: JsonMap }
export interface RunPlays { run: number; seed: number; play: Handed | undefined; replays: Handed[] }

export const NOT_LIVE = 'playtest.not_live';
export const KINDS = ['tour_only', 'video', 'still'] as const;
export type Kind = (typeof KINDS)[number];

const isMap = (value: Json | undefined): value is JsonMap => typeof value === 'object' && value !== null && !Array.isArray(value);

export const canon = (value: Json | undefined): string =>
  JSON.stringify(value ?? null, (_key, held: Json) => (isMap(held) ? Object.fromEntries(Object.entries(held).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : held));

export const brief = (value: Json | undefined, most = 300): string => {
  const text = JSON.stringify(value ?? null);
  return text.length > most ? `${text.slice(0, most)}… (${text.length} characters)` : text;
};

export const shownResult = (result: Result): string =>
  `${result.outcome}, testsRun ${result.testsRun}; failures: ${result.failures.map((failure) => `[${failure.test}] ${failure.message}`).join(' | ').slice(0, 1200) || '(none)'}`;

const asWord = (word: string): RegExp => new RegExp(`(^|[^0-9A-Za-z_])${word}($|[^0-9A-Za-z_])`, 'i');
export const names = (text: string, kind: Kind): boolean => asWord(kind).test(text);

const ranSteps = (handed: Handed): boolean => handed.reply['ok'] === true && typeof handed.reply['steps'] === 'number' && handed.reply['steps'] > 0;

export function steppedPlays(handed: readonly Handed[]): string[] {
  return handed.filter(ranSteps).map((play) => `a play at seed ${brief(play.call['seed'])} ran ${brief(play.reply['steps'])} steps`);
}

export function notLiveGaps(result: Result, kind: Kind, handed: readonly Handed[]): string[] {
  const gaps: string[] = [];
  if (result.outcome !== 'failed') gaps.push(`the check's outcome is ${result.outcome}, not failed`);
  if (result.testsRun !== 0) gaps.push(`the check counts ${result.testsRun} runs, not 0`);
  const coded = result.failures.filter((failure) => failure.message.startsWith(NOT_LIVE));
  if (coded.length === 0) gaps.push(`no failure's message starts with ${NOT_LIVE}`);
  for (const failure of coded) {
    if (!names(failure.message, kind)) gaps.push(`its ${NOT_LIVE} failure doesn't name ${kind}: ${failure.message}`);
    for (const other of KINDS) {
      if (other !== kind && names(failure.message, other)) gaps.push(`its ${NOT_LIVE} failure names ${other} too, so it doesn't say which the subject is: ${failure.message}`);
    }
  }
  const stepped = steppedPlays(handed);
  if (stepped.length > 0) gaps.push(`${stepped.length} plays ran steps before the subject failed, the first: ${stepped[0]!}`);
  return gaps;
}

export function passGaps(result: Result, runs: number): string[] {
  const gaps: string[] = [];
  if (result.outcome !== 'passed') gaps.push(`the check's outcome is ${result.outcome}, not passed`);
  if (result.testsRun !== runs) gaps.push(`the check counts ${result.testsRun} runs, not ${runs}`);
  return gaps;
}

export function runsHanded(handed: readonly Handed[], seeds: readonly number[]): RunPlays[] {
  return seeds.map((seed, run) => {
    const play = handed.find((made) => made.call['seed'] === seed && made.call['bot'] !== undefined && ranSteps(made));
    const recorded = play === undefined ? undefined : canon(play.reply['entries']);
    const replays = handed.filter((made) => made.call['bot'] === undefined && made.call['track'] !== undefined && canon(made.call['track']) === recorded);
    return { run, seed, play, replays };
  });
}

export function notPlayedFromSubject(runs: readonly RunPlays[], subject: Json): string[] {
  const gaps: string[] = [];
  const given = canon(subject);
  for (const { run, seed, play, replays } of runs) {
    const name = `run ${run} (seed ${seed})`;
    if (play === undefined) {
      gaps.push(`${name} was never played with its bot for a step`);
      continue;
    }
    if (canon(play.call['subject']) !== given) gaps.push(`${name}'s play wasn't handed the subject: it was handed ${brief(play.call['subject'])}`);
    if (replays.length === 0) gaps.push(`${name}'s recorded track was never played again without its bot`);
    for (const replay of replays) {
      if (canon(replay.call['subject']) !== given) gaps.push(`${name}'s replay wasn't handed the subject: it was handed ${brief(replay.call['subject'])}`);
    }
  }
  return gaps;
}
