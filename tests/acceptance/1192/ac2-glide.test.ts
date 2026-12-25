import { afterAll, describe, expect, it } from 'vitest';
import { LOOK, splitDoc, splitRows } from './fixtures.ts';
import { AC, TIMEOUT, clusteredOf, distance, meanOf, none, removeTemps, render, show, type Clustered, type JsonObject, type Vec } from './helpers.ts';

afterAll(removeTemps);

const ROWS = splitRows();
const DOC = splitDoc(ROWS);
const SPLIT = 6;
const STEPS = 64;
const EDGE = 2 ** SPLIT;
const ZOOMS = [...Array.from({ length: STEPS }, (_, k) => EDGE * 2 ** (k / STEPS)), 2 * EDGE * (1 - 1e-9)];
const townOf = (key: string): string => key[0]!;
const meanWhere = (keep: (key: string) => boolean): Vec => meanOf(ROWS.filter((r) => keep(r.key)).map((r) => [r.x, r.y]));
const PARENT = meanWhere(() => true);
const CHILD: Record<string, Vec> = { a: meanWhere((k) => townOf(k) === 'a'), b: meanWhere((k) => townOf(k) === 'b') };

const at = (zoom: number): JsonObject => ({ doc: DOC, item: 'fires', t: 0, look: LOOK, view: { zoom } });
const zoomed = (zooms: number[]): Clustered[] => render('geometry', zooms.map(at)).map((answer, i) => clusteredOf(answer, `zoom ${zooms[i]}`));

interface Glide { share: number; failures: string[] }
function glideAt(got: Clustered, zoom: number): Glide {
  const failures: string[] = [];
  const shares = ROWS.map(({ key }) => {
    const place = got.places[key];
    if (!place) { failures.push(`zoom ${zoom}: ${key} has no place`); return 0; }
    const child = CHILD[townOf(key)]!;
    const share = distance(place, PARENT) / distance(child, PARENT);
    const on = PARENT.map((v, i) => v + share * (child[i]! - v));
    if (distance(place, on) > 1e-6) failures.push(`zoom ${zoom}: ${key} draws at ${show(place)}, off the way from ${show(PARENT)} to ${show(child)}`);
    return share;
  });
  if (Math.max(...shares) - Math.min(...shares) > 1e-5) failures.push(`zoom ${zoom}: members are between ${Math.min(...shares)} and ${Math.max(...shares)} of their way`);
  return { share: shares[0]!, failures };
}

describe(`${AC[2]} a cluster of 200 that splits into 120 and 80`, () => {
  it(`${AC[2]} at the bucket of the first split every member glides from the parent's position to its child's between the bucket's edges by zoom alone, and a seek mid-glide equals zooming there`, () => {
    const before = zoomed(Array.from({ length: SPLIT }, (_, b) => 1.5 * 2 ** b));
    expect(before.map((c) => c.clusters.map((k) => k.count)), `one cluster of 200 at every bucket below ${SPLIT}`).toEqual(before.map(() => [200]));
    const steps = zoomed(ZOOMS);
    expect(steps[0]!.clusters.map((c) => c.count).sort((a, b) => b - a), `two clusters of 120 and 80 at bucket ${SPLIT}`).toEqual([120, 80]);
    const glides = steps.map((got, i) => glideAt(got, ZOOMS[i]!));
    none(glides.flatMap((g) => g.failures), 'every member on its way');
    const shares = glides.map((g) => g.share);
    expect(shares[0]!, 'at the lower edge every member is at the parent\'s position').toBeLessThanOrEqual(1e-6);
    expect(Math.abs(shares.at(-1)! - 1), 'at the upper edge every member is at its child\'s position').toBeLessThanOrEqual(1e-5);
    none(shares.flatMap((s, i) => (i > 0 && s < shares[i - 1]! - 1e-6 ? [`zoom ${ZOOMS[i]}: ${s} of the way, after ${shares[i - 1]}`] : [])), 'the glide never turns back');
    const mid = shares.findIndex((s) => s > 0.05 && s < 0.95);
    expect(mid, `some zoom between the edges finds the members under way: ${show(shares)}`).toBeGreaterThan(0);
    const zoom = ZOOMS[mid]!;
    const [seeked] = zoomed([zoom]);
    const closer = zoomed([1, 8, EDGE, zoom]).at(-1);
    const farther = zoomed([4 * EDGE, 2 * EDGE, zoom]).at(-1);
    expect([show(closer, 1e7) === show(seeked, 1e7), show(farther, 1e7) === show(seeked, 1e7)], `zoom ${zoom} seeked equals zoom ${zoom} reached from below and from above`).toEqual([true, true]);
  }, TIMEOUT);
});
