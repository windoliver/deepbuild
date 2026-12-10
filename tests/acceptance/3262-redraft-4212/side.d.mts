import type { Fed } from '../3262/side.mjs';

export interface Restart { after: number; ended: string[]; threads: string[]; docs: { doc: string; revs: number[]; writers: string[] }[] }

export interface ComparedWithRecord {
  calls: number;
  kept: number;
  scenarios: number;
  outcomes: Record<string, number>;
  restarts: Restart[];
  difference: { n: number; text: string } | null;
}

export function showBinary(): string;
export function compareWithRecord(name: string, feed: (side: Fed) => Promise<void>): Promise<ComparedWithRecord>;
