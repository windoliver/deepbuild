// #851: what a shell.journeys check's input lets deep.canvas.play play (Check input: shell journeys): a run's journey,
// device and size must be ones the input gives, and its level policy, pause and budget the input's own.

/** A shell.journeys input's journeys, devices and sizes, and the level policy, pause and budget each run takes. */
export interface ShellInput { journeys?: unknown; devices?: unknown; sizes?: unknown; level?: unknown; pause?: unknown; budget?: unknown; moves?: unknown; replay?: unknown; clock?: unknown; daily?: unknown }

import { canonicalize, isRecord as isPlain, type JsonValue } from '@deepbuild/contracts';

/** A value as canonical JSON, so two values parsed apart compare; nothing (an absent field) as its own word. */
const canonical = (v: unknown): string => (v === undefined ? 'undefined' : Buffer.from(canonicalize(v as JsonValue)).toString('utf8'));

/** #851's journeys, devices and sizes when a shell.journeys input names none. */
const SHELL_ALL = {
  journeys: ['title_to_level', 'unlock', 'carry', 'pause', 'credits', 'back', 'focus', 'prompts', 'layout', 'wired'],
  devices: ['keys', 'pad', 'touch'],
  sizes: [[1512, 982], [2400, 1080]],
};
const REPLAYED_LATER = 3 * 86_400;
function dailyRuns(input: ShellInput): Record<string, unknown>[] {
  const runs = isPlain(input.daily) ? (input.daily as { runs?: unknown }).runs : undefined;
  return Array.isArray(runs) ? runs.filter(isPlain) : [];
}
export function shellClocks(input: ShellInput, shell: unknown): unknown[] {
  const s = (isPlain(shell) ? shell : {}) as Record<string, unknown>;
  const clocks = [input.clock, ...dailyRuns(input).map((r) => r['clock'])].filter((c) => c !== undefined);
  if (s['of'] === undefined) return clocks;
  return clocks.filter(isPlain).map((c) => ({ ...c, start: Number((c as { start?: unknown }).start) + REPLAYED_LATER }));
}
/** Why a run's shell isn't one the shell.journeys input gives, or nothing (#851). */
export function shellRefusal(input: ShellInput, shell: unknown): string | undefined {
  const s = (isPlain(shell) ? shell : {}) as Record<string, unknown>;
  const list = (v: unknown, all: unknown[]): string[] => (Array.isArray(v) ? v : all).map(canonical);
  const journeys = list(input.journeys, SHELL_ALL.journeys);
  const alone = s.journey === 'replay' && s.of !== undefined && ['moves', 'daily'].some((j) => journeys.includes(canonical(j)));
  if (!alone && !journeys.includes(canonical(s.journey))) return `the journey ${String(s.journey)} isn't one it gives`;
  if (!list(input.devices, SHELL_ALL.devices).includes(canonical(s.device))) return `the device ${String(s.device)} isn't one it gives`;
  if (!list(input.sizes, SHELL_ALL.sizes).includes(canonical(s.size))) return `the size ${canonical(s.size)} isn't one it gives`;
  const levels = [input.level, ...dailyRuns(input).filter((r) => r['actions'] !== undefined).map((r) => ({ ...(isPlain(input.level) ? input.level : {}), actions: r['actions'] }))].map(canonical);
  if (s.level !== undefined && !levels.includes(canonical(s.level))) return 'its level isn\'t the one it gives';
  for (const k of ['pause', 'budget', 'moves', 'replay'] as const) if (s[k] !== undefined && canonical(s[k]) !== canonical(input[k])) return `its ${k} isn't the one it gives`;
  return undefined;
}

export function levelTracks(reply: Record<string, unknown>): unknown[] {
  const shell = (isPlain(reply.shell) ? reply.shell : {}) as { level_tracks?: unknown };
  return Array.isArray(shell.level_tracks) ? shell.level_tracks.map((t) => (isPlain(t) ? t.entries : undefined)) : [];
}
