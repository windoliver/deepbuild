import type { Failure } from '@deepbuild/conformance';
import { fromDriver, type DriverLocator, type Locator } from './journey.js';

export interface KeyFact { locator: DriverLocator; line: number | null; action: 'click' | 'fill' | 'hover'; stops: number; bound: number | null; reached: boolean; key: 'Enter' | 'Space' | null }
export type KeysState = 'reached' | 'not reached' | 'reached and nothing happened';
export interface KeysStep { id: string; line: number | null; state: KeysState; stops: number; locator: Locator | null; failure: Failure | null }
interface Ran { id: string; outcome: string; keys: KeyFact[]; failure: Failure | null }

export function keysSteps(ran: Ran[], lines: Map<string, number | null>, dropsCount = false): KeysStep[] {
  const steps = ran.filter((r) => r.outcome !== 'unrun' && r.outcome !== 'stopped').map((r): KeysStep => {
    const missed = r.keys.find((k) => !k.reached);
    const last = r.keys.at(-1);
    const stops = r.keys.reduce((n, k) => n + k.stops, 0);
    const state: KeysState = missed || r.outcome === 'overran' ? 'not reached' : r.outcome === 'failed' ? 'reached and nothing happened' : 'reached';
    const counted = dropsCount && state === 'reached' ? 0 : stops;
    return { id: r.id, line: lines.get(r.id) ?? null, state, stops: counted, locator: missed ?? last ? fromDriver((missed ?? last)!.locator) : null, failure: state === 'reached' ? null : r.failure };
  });
  return steps.sort((a, b) => b.stops - a.stops);
}

const describe = (l: Locator | null): string => (!l ? 'its control' : l.testId ? `getByTestId('${l.testId}')` : l.label ? `getByLabel('${l.label}')` : `getByRole('${l.role ?? ''}'${l.name === undefined ? '' : `, { name: '${l.name}' }`})`);

export function keysFailure(journey: string, steps: KeysStep[]): Failure | null {
  const missed = steps.find((s) => s.state !== 'reached');
  if (!missed) return null;
  if (missed.state === 'reached and nothing happened' && missed.failure) return { ...missed.failure, assertion: true, message: `from the keyboard, step ${missed.id}: ${missed.failure.message}` };
  return { test: `${journey} › ${missed.id} by keys`, file: journey, line: missed.line ?? 0, stack: null, assertion: true, message: `from the keyboard, step ${missed.id} was not reached: ${describe(missed.locator)} took no focus after ${missed.stops} presses of Tab` };
}
