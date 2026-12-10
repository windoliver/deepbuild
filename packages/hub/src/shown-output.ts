import type { RecordedRun } from '@deepbuild/gate';
import type { Plant } from './plant.js';

export function shownOf(o: RecordedRun['output'], plant: Plant | undefined): string {
  const parts = [o.stderr, o.stdout].filter((t) => t.trim());
  const shown = plant === 'keeps-output-head' ? parts.map((t) => t.slice(0, 2000)).join('\n').slice(0, 2000) : parts.map((t) => t.slice(-2000)).join('\n').slice(-2000);
  return JSON.parse(JSON.stringify(shown)) as string;
}
