import { expect } from 'vitest';
import { docId, presentedFailures, run, scenarioOf, show as deepShow } from '../2014/helpers.ts';
import { strip } from '../506/helpers.ts';
import { LOOK } from '../898/helpers.ts';
import { binOf } from '../900/helpers.ts';
import { accepted, answers, arr, num, obj, show, type JsonObject, type JsonValue } from '../1374/helpers.ts';
import type { Xy } from './closed-forms.ts';

export { REPO, TIMEOUT, accepted, answers, arr, inconclusive, num, obj, sha256, show, str, useDir, useRender, type JsonObject, type JsonValue } from '../1374/helpers.ts';

export const AC = {
  1: 'AC1 #1369.81df166f', 2: 'AC2 #1369.b036cdd3', 3: 'AC3 #1369.10a67c78', 4: 'AC4 #1369.5ad72f3f',
  5: 'AC5 #1369.82998afb', 6: 'AC6 #1369.9446b167', 7: 'AC7 #1369.7230c965', 8: 'AC8 #1369.ce696299',
} as const;
export const FLICKS = 705_600_000;
export const DOC = docId(1369);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export function plantedFails(failures: readonly string[], names: string, planted: string): void {
  expect(failures.length, `the planted ${planted} fails the check`).toBeGreaterThan(0);
  expect(failures.join('\n'), `the planted ${planted}'s failure names ${names}`).toContain(names);
}

export function markOn2d(render: string, doc: JsonObject, item: string, planted?: string): JsonObject {
  const [answer] = answers(render, 'geometry', [{ doc, item, t: 0, look: LOOK, view: { zoom: 1 }, ...(planted ? { planted } : {}) }]);
  return accepted(answer, `${item}'s geometry${planted ? ` (planted ${planted})` : ''}`);
}

export interface Ask { t: number; play?: boolean }
export function marksIn3d(evidence: string, document: JsonObject, items: string[], asks: Ask[], planted?: string): Record<string, JsonObject>[] {
  const calls = [deepShow(DOC, strip(document)), ...asks.map((a) => ({ call: 'geometry', doc: DOC, items: [...items], t: a.t, ...(a.play ? { play: { fps: 30 } } : {}) }))];
  const replies = run(binOf(), scenarioOf(evidence, [DOC], calls, planted));
  none(presentedFailures(replies[0]!).filter((f) => !f.includes('geo.scale_varies')), `${String(document['title'])} is presented`);
  return replies.slice(1).map((reply, k) => {
    expect(reply['code'], `the geometry call at ${asks[k]!.t} flicks answers: ${show(reply)}`).toBeUndefined();
    const rows = arr(reply['items'], 'the geometry reply\'s items').map((r) => obj(r, 'an item row'));
    return Object.fromEntries(items.map((id) => {
      const row = rows.find((r) => r['id'] === id);
      expect(row, `the geometry reply has a row for ${id}: ${show(reply)}`).toBeDefined();
      return [id, row!];
    }));
  });
}

export const xy = (value: JsonValue | undefined, what: string): Xy => {
  const pair = arr(value, what);
  expect(pair.length, `${what} is a point`).toBe(2);
  return [num(pair[0], `${what}[0]`), num(pair[1], `${what}[1]`)];
};
export const points = (value: JsonValue | undefined, what: string): Xy[] => arr(value, what).map((p, i) => xy(p, `${what}[${i}]`));

export interface Bar { km: number; px: number; ends: [Xy, Xy] }
export function barOf(row: JsonObject, id: string): Bar {
  expect(row['refused'] ?? null, `${id} draws a bar, not a refusal: ${show(row)}`).toBeNull();
  const bar = obj(row['bar'], `${id}.bar`);
  const ends = points(bar['ends'], `${id}.bar.ends`);
  expect(ends.length, `${id} has two ends`).toBe(2);
  return { km: num(bar['km'], `${id}.bar.km`), px: num(bar['px'], `${id}.bar.px`), ends: [ends[0]!, ends[1]!] };
}
export const spanOf = ([a, b]: readonly [Xy, Xy] | readonly Xy[]): number => Math.hypot(b![0] - a![0], b![1] - a![1]);
export const angleOf = (row: JsonObject, id: string): number => num(row['angle'], `${id}.angle`);
