import type { Failure } from '@deepbuild/conformance';
import { fromDriver, type DriverLocator, type Locator } from './journey.js';
import { describeLocator } from './screens.js';

export interface KeyFact { locator: DriverLocator; line: number | null; stops: number; bound: number | null; reached: boolean; key: 'Enter' | 'Space' | null }
export type KeysState = 'reached' | 'not reached' | 'reached and nothing happened';
export interface KeysStep { id: string; line: number | null; state: KeysState; stops: number | null; locator: Locator | null; failure: Failure | null }
interface Ran { id: string; outcome: string; keys: KeyFact[]; target: DriverLocator | null; failure: Failure | null }

export function keysSteps(ran: Ran[], lines: Map<string, number | null>, dropsCount = false): KeysStep[] {
  const steps = ran.map((r): KeysStep => {
    const line = lines.get(r.id) ?? null;
    if (r.outcome === 'unrun' || r.outcome === 'stopped') return { id: r.id, line, state: 'not reached', stops: null, locator: r.target ? fromDriver(r.target) : null, failure: null };
    const missed = r.keys.find((k) => !k.reached);
    const shown = missed ?? r.keys.at(-1);
    const stops = r.keys.reduce((n, k) => n + k.stops, 0);
    const state: KeysState = missed || r.outcome === 'overran' ? 'not reached' : r.outcome === 'failed' ? 'reached and nothing happened' : 'reached';
    return { id: r.id, line, state, stops: dropsCount && state === 'reached' ? 0 : stops, locator: shown ? fromDriver(shown.locator) : null, failure: state === 'reached' ? null : r.failure };
  });
  return steps.sort((a, b) => (b.stops ?? -1) - (a.stops ?? -1));
}

const why = (s: KeysStep): string => {
  if (s.state === 'reached and nothing happened') return s.failure?.message ?? 'its control was pressed and nothing happened';
  if (s.stops === null) return `the walk stopped at an earlier step${s.locator ? `, so ${describeLocator(s.locator)} was never tried` : ''}`;
  return `${s.locator ? describeLocator(s.locator) : 'its control'} took no focus after ${s.stops} presses of Tab`;
};
export function keysFailure(journey: string, steps: KeysStep[]): Failure | null {
  const missed = steps.find((s) => s.state !== 'reached');
  if (!missed) return null;
  const message = `from the keyboard, step ${missed.id} was ${missed.state}: ${why(missed)}`;
  return missed.state === 'reached and nothing happened' && missed.failure
    ? { ...missed.failure, assertion: true, message }
    : { test: `${journey} › ${missed.id} by keys`, file: journey, line: missed.line ?? 0, stack: null, assertion: true, message };
}
