import { deepOn, SURFACE, type Machine, type Ran } from '../1338/helpers.ts';

export const readRows = (m: Machine): Promise<Ran> => deepOn(m, [...SURFACE.read, '--json']);

export function rowsNaming(r: Ran, session: string): unknown[] {
  let rows: unknown;
  try { rows = (JSON.parse(r.stdout) as { rows?: unknown }).rows; } catch { return []; }
  return Array.isArray(rows) ? rows.filter((row) => JSON.stringify(row).includes(session)) : [];
}
