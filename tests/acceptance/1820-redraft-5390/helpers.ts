import { expect } from 'vitest';
import { asks, yes, type Line, type Outcome, type World } from '../1731/helpers.ts';
import { job, until } from '../1820-redraft-3525/helpers.ts';

export type Twin = 'disk-one-times' | 'license-file-unread' | undefined;
export const TWIN = process.env.PLANT_5390 as Twin;
if (TWIN !== undefined && TWIN !== 'disk-one-times' && TWIN !== 'license-file-unread') throw Error(`PLANT_5390=${String(TWIN)} names no twin`);

export async function fetchAfterOneYes(w: World, args: Line): Promise<Outcome> {
  const before = (await asks(w)).length;
  const first = await job(w, args);
  if (first.value.status !== 'held') return first;
  const authority = (await asks(w)).slice(before).filter((a) => a.kind === 'authority');
  if (authority.length === 1) expect((await yes(w, authority[0]!)).code, `the yes to ${authority[0]!.handle}`).toBe(0);
  return until(w, args);
}

const UNIT: Record<string, number> = { '': 1, b: 1, byte: 1, bytes: 1, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12, kib: 2 ** 10, mib: 2 ** 20, gib: 2 ** 30, tib: 2 ** 40 };
export function byteCountsIn(text: string): number[] {
  return [...text.matchAll(/(?<![\w.])(\d[\d,_]*(?:\.\d+)?)\s*(bytes?|[kmgt]i?b)?(?!\w|\.\d)/gi)]
    .map((m) => Number(m[1]!.replace(/[,_]/g, '')) * (UNIT[(m[2] ?? '').toLowerCase()] ?? 1));
}
