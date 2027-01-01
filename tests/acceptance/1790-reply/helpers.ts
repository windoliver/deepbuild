import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { ALPHA, PROCESSES, SESSIONS, obj, run, show, type JsonObject, type JsonValue } from '../138/helpers.ts';
import type { Played } from '../1790-stale/helpers.ts';

export { useEvidence } from '../138/helpers.ts';
export { TIMEOUT, useShows } from '../579/helpers.ts';
export {
  CLEAN, CRITERIA, DIRECT_INPUTS_ONLY, READS_BACK_ONLY, STORES_STALE_FLAG, chainSwappedIn, sceneSwappedIn,
} from '../1790-stale/helpers.ts';

const PATCH = '01JB1790P00000000000000009';

export interface Step { what: string; outcome: 'presented' | 'applied'; call: JsonObject }

export const wholeRevision = (what: string, document: JsonObject): Step => ({ what, outcome: 'presented', call: { document, include: ['issues'] } });

export const patchOn = (what: string, doc: string, base: number, op: JsonObject): Step =>
  ({ what, outcome: 'applied', call: { patch: { patch: PATCH, doc, base, reason: 'a patch that changes only a value', ops: [op] } } });

export function staleRow(document: JsonObject, entry: string): JsonObject {
  const record = obj(obj(document['assets'], 'the document: assets')[entry], `the asset record ${entry}`);
  return { entry, job: obj(record['made_by'], `${entry}'s own made_by record`) };
}

export function staleInReplies(bin: string, root: string, played: Played, steps: readonly Step[]): JsonValue[] {
  const state = join(root, 'state');
  mkdirSync(state, { recursive: true });
  const replies = run(bin, {
    evidence: played.store, state, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [played.doc]: { panel: 'main' } },
    packs: played.packs, jobs: played.jobs,
    calls: steps.map((step): JsonObject => ({ call: 'deep_show', session: ALPHA.id, doc: played.doc, ...step.call })),
  });
  return steps.map((step, k) => {
    const reply = replies[k]!;
    expect([reply['outcome'], reply['rev']], `${step.what} is ${step.outcome} as revision ${k + 1}: ${show(reply, 3000)}`).toEqual([step.outcome, k + 1]);
    return reply['stale'] ?? null;
  });
}
