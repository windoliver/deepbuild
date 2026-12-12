import { expect, it } from 'vitest';
import {
  AC, GUARDS, PASSES, SUBJECT_BOX, TIMEOUT, arr, asksOf, fixtureName, flipMap, isObject, obj, perceptualOf, perceptualOracleBuilt, perceptualRow,
  perceptualWorld, reasonOf, requestsLogged, rowOf, runOracleLane, show, storeFile, studioPicture, toolResult, writeWorld, TOOL,
  type JsonObject, type JsonValue, type PerceptualWorld, type Picture,
} from './helpers.ts';

const FULL = fixtureName('full-scene');
const STUDIO = fixtureName('studio');
const WIDE = fixtureName('wide');
const ROOM: Picture['background'] = { from: [0.05, 0.05, 0.05], to: [0.35, 0.35, 0.35], item: 'room' };

function rmsKeys(value: JsonValue | undefined, path: string): string[] {
  if (Array.isArray(value)) return value.flatMap((each, i) => rmsKeys(each, `${path}[${i}]`));
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([key, each]) => [...(/rms/i.test(key) ? [`${path}.${key}`] : []), ...rmsKeys(each, `${path}.${key}`)]);
}

function comparedFlip(w: PerceptualWorld, record: JsonObject, name: string): { width: number; height: number; values: Float32Array } {
  const ask = obj(asksOf(record).find((a) => String(a['id']).startsWith('oracle:baseline:') && Array.isArray(a['fixtures']) && a['fixtures'].includes(name)), `the first-baseline ask of ${name} (${show(record['asks'], 1200)})`);
  const shows = obj(ask['shows'], `the ask's shows (${show(ask, 900)})`);
  return flipMap(storeFile(w, shows['oracle']), storeFile(w, shows['ours']), w.dir);
}
const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

it(`${AC[4]} a full-scene fixture pools FLIP at the 95th percentile of its pixels and a studio fixture as the mean over its subject's pixels, and no gate reads RMS or scores the final frame`, () => {
  const w = perceptualWorld();
  writeWorld(w, [
    perceptualRow(w, { slug: 'full-scene', perceptual: { pooling: 'p95' } }),
    perceptualRow(w, { slug: 'studio', perceptual: { pooling: 'subject', subject: 'subject' } }),
  ], {
    ours: {
      [FULL]: { background: ROOM, patches: [{ box: [0, 0, 20, 64], color: [0.9, 0.08, 0.08] }] },
      [STUDIO]: studioPicture({ background: ROOM, patches: [{ box: [16, 16, 32, 48], color: [0.1, 0.8, 0.1] }] }),
    },
    tool: { [FULL]: { background: ROOM }, [STUDIO]: studioPicture({ background: ROOM }) },
  });
  perceptualOracleBuilt();
  const record = runOracleLane(w);

  for (const name of [FULL, STUDIO]) {
    const tool = toolResult(record, name);
    expect(reasonOf(tool), `${name} has no baseline yet: ${show(tool, 900)}`).toMatch(/^no_baseline/);
    expect(arr(tool['comparisons'], `${name}'s comparisons`).map((c) => String(obj(c, 'a comparison')['pass'])).filter((p) => !PASSES.includes(p)), 'only the passes before the final frame are scored by their max').toEqual([]);
    expect(arr(perceptualOf(tool, name)['guards'], `${name}'s guards`).map((g) => String(obj(g, 'a guard')['name'])).filter((g) => !GUARDS.includes(g)), 'no gate beyond the named guards').toEqual([]);
    expect(rmsKeys(rowOf(record, name), name), 'no RMS is read').toEqual([]);
  }

  const full = perceptualOf(toolResult(record, FULL), FULL);
  expect(full['pooling']).toBe('p95');
  const fullMap = [...comparedFlip(w, record, FULL).values].sort((a, b) => a - b);
  const rank = (q: number): number => fullMap[Math.min(fullMap.length - 1, q)] ?? Number.NaN;
  const n = fullMap.length;
  expect(Math.abs(mean(fullMap) - rank(Math.floor(0.95 * n))), 'the full scene\'s mean and 95th percentile differ').toBeGreaterThan(0.02);
  expect(Number(full['flip'])).toBeGreaterThanOrEqual(rank(Math.floor(0.949 * n)));
  expect(Number(full['flip'])).toBeLessThanOrEqual(rank(Math.ceil(0.951 * n)));

  const studio = perceptualOf(toolResult(record, STUDIO), STUDIO);
  expect(studio['pooling']).toBe('subject');
  const studioMap = comparedFlip(w, record, STUDIO);
  const [x0, y0, x1, y1] = SUBJECT_BOX;
  const onSubject: number[] = [];
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) onSubject.push(studioMap.values[y * studioMap.width + x] ?? Number.NaN);
  const subjectMean = mean(onSubject);
  expect(Math.abs(subjectMean - mean([...studioMap.values])), 'the subject\'s mean and the frame\'s mean differ').toBeGreaterThan(0.02);
  expect(Math.abs(Number(studio['flip']) - subjectMean), `the studio's pooled FLIP ${String(studio['flip'])} is the mean over its subject's pixels, ${subjectMean}`).toBeLessThanOrEqual(1e-4);
}, TIMEOUT);

it(`${AC[4]} a fixture whose frame isn't square is refused before any runner runs when its lane wrote no sensor fit, and runs with the lane's sensor fit in every request when it did`, () => {
  const wide = (w: PerceptualWorld) => perceptualRow(w, { slug: 'wide', settings: { samples: 16, resolution: [64, 48] }, perceptual: { pooling: 'subject', subject: 'subject' } });
  const pictures = { ours: { [WIDE]: studioPicture() }, tool: { [WIDE]: studioPicture() } };
  const unfit = perceptualWorld();
  writeWorld(unfit, [wide(unfit)], pictures, { lights: false });
  perceptualOracleBuilt();
  const refused = rowOf(runOracleLane(unfit), WIDE);
  expect(refused['verdict'], show(refused, 900)).toBe('INVALID');
  expect(refused['reason']).toBe('not_square: 64x48 and the lane wrote no sensor fit');
  expect([...requestsLogged(unfit, 'ours'), ...requestsLogged(unfit, TOOL)].filter((r) => r['fixture'] === WIDE), 'no request for it reached a runner').toEqual([]);

  const fitted = perceptualWorld();
  writeWorld(fitted, [wide(fitted)], pictures, { lights: false, lane: { sensor_fit: 'horizontal' } });
  const ran = rowOf(runOracleLane(fitted), WIDE);
  expect(reasonOf(ran), show(ran, 900)).not.toMatch(/^not_square/);
  const asked = [...requestsLogged(fitted, 'ours'), ...requestsLogged(fitted, TOOL)].filter((r) => r['fixture'] === WIDE);
  expect(asked.length, 'the fitted fixture reached its runners').toBeGreaterThan(0);
  expect(asked.map((r) => obj(r['settings'], 'a request\'s settings')['sensor_fit']), 'every request carries the lane\'s sensor fit').toEqual(asked.map(() => 'horizontal'));
}, TIMEOUT);
