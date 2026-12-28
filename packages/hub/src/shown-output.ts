import type { RecordedRun } from '@deepbuild/gate';
import type { Plant } from './plant.js';

export const ownCopy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function shownOf(o: RecordedRun['output'], plant: Plant | undefined): string {
  const parts = [o.stderr, o.stdout].filter((t) => t.trim());
  const shown = plant === 'keeps-output-head' ? parts.map((t) => t.slice(0, 2000)).join('\n').slice(0, 2000) : parts.map((t) => t.slice(-2000)).join('\n').slice(-2000);
  return ownCopy(shown);
}
