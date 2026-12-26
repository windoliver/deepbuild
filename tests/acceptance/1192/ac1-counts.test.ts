import { afterAll, describe, expect, it } from 'vitest';
import { LOOK, MAX_BUCKET, WORLD_U, edgeRowsLost, worldAt, worldDoc, worldRows } from './fixtures.ts';
import { AC, TIMEOUT, checked, clusteredOf, countedRows, distance, errorsOf, none, plantedFails, removeTemps, render, show, type Clustered, type JsonObject, type Planted } from './helpers.ts';

afterAll(removeTemps);

const ROWS = worldRows();
const DOC = worldDoc(ROWS);
const RADIUS_PX = 40;
const BUCKETS = Array.from({ length: MAX_BUCKET + 1 }, (_, b) => b);
const across = (dx: number): number => dx - WORLD_U * Math.round(dx / WORLD_U);

interface Expected { at: [number, number]; members: string[] }
function visited(bucket: number): Map<string, Expected> {
  const radius = RADIUS_PX / 2 ** bucket;
  const rows = ROWS.map((r) => ({ key: r.key, at: worldAt(r.lon, r.lat) })).sort((a, b) => (a.key < b.key ? -1 : 1));
  const columns = Math.min(1024, Math.floor(WORLD_U / radius));
  const cell = WORLD_U / columns;
  const cellOf = ([x, y]: [number, number]): [number, number] => [Math.floor(x / cell), Math.floor(y / cell)];
  const grid = new Map<string, number[]>();
  rows.forEach((r, i) => { const at = cellOf(r.at).join(); grid.set(at, [...(grid.get(at) ?? []), i]); });
  const claimed = new Array<boolean>(rows.length).fill(false);
  const out = new Map<string, Expected>();
  rows.forEach((seed, s) => {
    if (claimed[s]) return;
    const [cx, cy] = cellOf(seed.at);
    const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => grid.get([(cx + i + columns) % columns, cy + j].join()) ?? []));
    const group = near.filter((i) => !claimed[i] && Math.hypot(across(rows[i]!.at[0] - seed.at[0]), rows[i]!.at[1] - seed.at[1]) <= radius);
    for (const i of group) claimed[i] = true;
    const mean = (f: (i: number) => number): number => group.reduce((sum, i) => sum + f(i), 0) / group.length;
    const x = seed.at[0] + mean((i) => across(rows[i]!.at[0] - seed.at[0]));
    out.set(seed.key, { at: [((x % WORLD_U) + WORLD_U) % WORLD_U, mean((i) => rows[i]!.at[1])], members: group.map((i) => rows[i]!.key).sort() });
  });
  return out;
}

const at = (bucket: number): JsonObject => ({ doc: DOC, item: 'fires', t: 0, look: LOOK, view: { zoom: 1.5 * 2 ** bucket } });
const zoomed = (buckets: number[]): Clustered[] => render('geometry', buckets.map(at)).map((answer, i) => clusteredOf(answer, `bucket ${buckets[i]}`));

function bucketFailures(got: Clustered, bucket: number): string[] {
  const failures: string[] = [];
  if (got.bucket !== bucket) failures.push(`zoom ${1.5 * 2 ** bucket} answers bucket ${got.bucket}, want ${bucket}`);
  if (countedRows(got) !== ROWS.length) failures.push(`bucket ${bucket}: the counts sum to ${countedRows(got)}, want ${ROWS.length}`);
  const want = visited(bucket);
  const alone = [...want].filter(([, e]) => e.members.length < 2).map(([key]) => key).sort();
  if (show(got.singles.slice().sort(), 1e7) !== show(alone, 1e7)) failures.push(`bucket ${bucket}: ${got.singles.length} rows draw on their own, want the ${alone.length} no other row lies within ${RADIUS_PX} px of`);
  const clusters = [...want].filter(([, e]) => e.members.length >= 2);
  if (got.clusters.length !== clusters.length) failures.push(`bucket ${bucket}: ${got.clusters.length} clusters, want ${clusters.length}`);
  for (const [key, e] of clusters) {
    const c = got.clusters.find((g) => g.key === key);
    if (!c) failures.push(`bucket ${bucket}: no cluster ${key} of ${e.members.length} rows`);
    else if (c.count !== e.members.length || show(c.members.slice().sort(), 1e7) !== show(e.members, 1e7)) failures.push(`bucket ${bucket}: cluster ${key} counts ${c.count} rows, want ${e.members.length}`);
    else if (distance(c.at, e.at) > 1e-6) failures.push(`bucket ${bucket}: cluster ${key} stands at ${show(c.at)}, want its members' mean ${show(e.at)}`);
  }
  return failures;
}

const lostAt = (planted?: Planted): { bucket: unknown; expected: unknown; drawn: unknown }[] =>
  checked({ doc: DOC, look: LOOK }, planted).issues.filter((i) => i.code === 'density.lost' && i.actual['set'] === 'fires' && i.severity === 'error')
    .map(({ actual }) => ({ bucket: actual['bucket'], expected: actual['expected'], drawn: actual['drawn'] }));

describe(`${AC[1]} ten thousand seeded points clustered at sixteen buckets`, () => {
  it(`${AC[1]} at each of 16 buckets the counts of clusters plus unclustered rows sum to 10,000, every cluster is the rows its first row claims within 40 px, and bucket 7 is identical zoomed from 0, from 15 and seeked`, () => {
    const up = zoomed(BUCKETS);
    none(up.flatMap((got, bucket) => bucketFailures(got, bucket)), 'the clusters at 16 buckets');
    const down = zoomed(BUCKETS.slice(7).reverse());
    const [seeked] = zoomed([7]);
    expect(show(down.at(-1), 1e8) === show(up[7], 1e8), 'bucket 7 zoomed from 15 equals bucket 7 zoomed from 0').toBe(true);
    expect(show(seeked, 1e8) === show(up[7], 1e8), 'bucket 7 seeked equals bucket 7 zoomed from 0').toBe(true);
  }, TIMEOUT);

  it(`${AC[1]} density.conserve holds on the set; a planted clusterer that drops rows within 1 px of the antimeridian fails it, naming the bucket and the count, and one that draws a row twice fails it, naming the row`, () => {
    const honest = checked({ doc: DOC, look: LOOK });
    expect(errorsOf(honest), 'the clustered set passes the check').toEqual([]);
    const want = BUCKETS.map((bucket) => ({ bucket, lost: edgeRowsLost(ROWS, bucket) })).filter(({ lost }) => lost > 0).map(({ bucket, lost }) => ({ bucket, expected: ROWS.length, drawn: ROWS.length - lost }));
    expect(want.length, 'the fixture has rows within 1 px of the antimeridian').toBeGreaterThan(0);
    const lost = lostAt('antimeridian_drop').sort((a, b) => Number(a.bucket) - Number(b.bucket));
    expect(lost, 'density.lost names each bucket that lost rows, the rows given and the rows drawn').toEqual(want);
    const twice = checked({ doc: DOC, look: LOOK }, 'row_drawn_twice').issues.filter((i) => i.code === 'density.twice' && i.severity === 'error');
    plantedFails(twice.map((i) => `the set ${show(i.actual['set'])} draws the row ${show(i.actual['row'])} twice`), `the set "fires" draws the row "${ROWS[0]!.key}" twice`, 'row_drawn_twice');
  }, TIMEOUT);
});
