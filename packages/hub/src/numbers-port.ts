import { CLASSIFIED, isItDone, isRework, type decisionOneInputs, type panelRows, type ReadingHit, type recomputeBaseline } from '@deepbuild/readings';
import type { Connection, EventInput } from '@deepbuild/record';

export interface NumbersOptions {
  raw(query: string): Promise<unknown[]>;
  now: () => number;
  append(connection: Connection, input: EventInput): Promise<void>;
  core: Connection;
  root: string;
  forge: string;
  token(): Promise<string | undefined>;
  keep(bytes: Uint8Array, source: string): Promise<string>;
  evidence(sha256: string): Promise<Uint8Array | null>;
  held(): readonly string[] | undefined;
  plant?: 'folds-seen-unseen' | 'one-median-per-run';
}
export interface NumbersReads {
  read(): Promise<{ rows: ReturnType<typeof panelRows>; decision_one: ReturnType<typeof decisionOneInputs> }>;
  search(query: string, session: string | undefined | { everyone: true }): Promise<(ReadingHit & { status: 'current' | 'STALE' })[]>;
  baseline(manifestPath: string): Promise<{ baseline_sha256: string; script: string; output: string; measures: ReturnType<typeof recomputeBaseline>['measures'] }>;
  refresh(): Promise<{ repos: string[]; unread: string[] }>;
  sample(before: number, manifest?: string): Promise<{ before: number; label_in: string; warning?: string; messages: { message: string; text: string }[] }>;
}

export const CLASSIFIERS = { is_it_done: isItDone, rework: isRework };
const AGE: [number, string][] = [[86_400_000, 'd'], [3_600_000, 'h'], [60_000, 'm'], [1000, 's']];
const ageOf = (ms: number): string => { for (const [unit, name] of AGE) if (ms >= unit) return `${Math.floor(ms / unit)}${name}`; return `${ms}ms`; };
export function numbersLines(rows: ReturnType<typeof panelRows>): string[] {
  return rows.map((r) => {
    const value = r.value === null ? 'unknown' : `${r.cost?.basis === 'estimated' && r.cost.at_least ? 'at least ' : ''}${r.value}`;
    const cost = r.cost ? ` ${r.cost.basis}${r.cost.basis === 'estimated' ? ` (${r.cost.rate_card})` : ''}` : '';
    const agreement = r.agreement ? ` agrees ${r.agreement.share.toFixed(2)} of ${r.agreement.n}, ${r.agreement.yes} yes, recall ${r.agreement.recall?.toFixed(2) ?? 'none'}, precision ${r.agreement.precision?.toFixed(2) ?? 'none'} ${r.agreement.status}` : r.id in CLASSIFIERS || r.id.endsWith(CLASSIFIED) ? ' not checked against your labels' : '';
    const by = r.by ? ` (${Object.entries(r.by).filter(([, ms]) => ms).map(([why, ms]) => `${why} ${ms}`).join(', ')})` : r.id === 'cache.low' ? ' cache hit rate low: most of the context was billed again' : '';
    return `${r.id}${r.subject ? ` ${r.subject}` : ''}: ${value} ${r.unit}${by}${cost}${r.complete === false ? ' incomplete' : ''}${r.band === 'over' && r.id !== 'cache.low' ? ' OVER BUDGET' : ''}${agreement} · ${r.source} · ${r.basis} · ${ageOf(r.age_ms)}${r.status === 'STALE' ? ' · STALE' : ''}${r.detail?.length ? ` ${JSON.stringify(r.detail)}` : ''}`;
  });
}
