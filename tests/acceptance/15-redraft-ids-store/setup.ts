import { afterEach } from 'vitest';
import { openEvidenceStore, type EvidenceError, type EvidenceStore, type Peer, type PutRequest } from '../../../packages/evidence/src/index.ts';
import { T0, anyUse, removeRoots, tempRoot } from '../15/helpers.ts';

export const journey: Peer = { role: 'deepbuild', via: 'journey' };

export interface Opened {
  root: string;
  store: EvidenceStore;
  clock: { now: number };
}

export function useStores(): (afterExistsCheck?: (sha256: string) => void | Promise<void>) => Promise<Opened> {
  afterEach(() => removeRoots());
  return async (afterExistsCheck) => {
    const root = tempRoot();
    const clock = { now: T0 };
    const store = await openEvidenceStore({ root, now: () => clock.now, ...(afterExistsCheck ? { hooks: { afterExistsCheck } } : {}) });
    return { root, store, clock };
  };
}

export const screenshot = (bytes: Uint8Array, source: string, extra: Partial<PutRequest> = {}): PutRequest => ({
  kind: 'screenshot', source, redaction: 'complete', license: anyUse, bytes, ...extra,
});

export const rejection = (promise: Promise<unknown>): Promise<EvidenceError | 'resolved'> =>
  promise.then(() => 'resolved' as const, (error: unknown) => error as EvidenceError);
