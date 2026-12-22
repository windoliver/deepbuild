import type { JsonValue } from '@deepbuild/contracts';

export interface GoalCheck { check: string; sha256: string; request: string; task: string }
export interface Goal { by: string | null; version: number; checks: GoalCheck[] }
export type Raw = (query: string, params?: readonly (string | number | bigint | null)[]) => Promise<unknown[]>;

export const commandOf = (check: string): string => `node --test ${check}`;
export const goalText = (request: string): string => `${request} is answered as the reference answers it`;

export const numberOf = (task: string): number => Number(task.slice(task.lastIndexOf('#') + 1));

export async function goalTasks(raw: Raw): Promise<Map<string, number[]>> {
  const rows = (await raw(`SELECT subject, data FROM events WHERE kind = 'goal.locked' ORDER BY log_pos`)) as { subject: string; data: string }[];
  return new Map(rows.map((r) => [r.subject, (JSON.parse(r.data) as Goal).checks.map((c) => numberOf(c.task))]));
}

export async function goalCheckOf(raw: Raw, task: string): Promise<GoalCheck | undefined> {
  const [row] = (await raw(`SELECT c.value AS held FROM events e, json_each(e.data, '$.checks') c WHERE e.kind = 'goal.locked' AND json_extract(c.value, '$.task') = ? ORDER BY e.log_pos DESC LIMIT 1`, [task])) as { held: string }[];
  return row ? JSON.parse(row.held) as GoalCheck : undefined;
}

export async function goalHolds(raw: Raw, check: string, sha256: string | null): Promise<boolean> {
  return (await raw(`SELECT 1 FROM events e, json_each(e.data, '$.checks') c WHERE e.kind = 'goal.locked' AND json_extract(c.value, '$.check') = ? AND json_extract(c.value, '$.sha256') = ? LIMIT 1`, [check, sha256])).length > 0;
}

export const goalRequirement = (c: GoalCheck): { [field: string]: JsonValue } => ({
  id: 'R1', text: goalText(JSON.stringify(c.request)), source_line: 'ask#L1', refuted_by: `${c.check} fails on the change`, check: c.check, on_base: 'fails', asserts: [], depth: 'unit', oracle: 'code', near_misses: [], command: commandOf(c.check),
});
