import { afterAll, describe, expect, it } from 'vitest';
import { childEnv, run } from '../26/helpers.ts';
import { CLI, cleanup, expectCaught, expectNoProblems, learnClaims, makeWorld, NODE, REPO, seedSession, startHub, stopHub, tagOf, withRecord, type Line, type World } from './helpers.ts';

afterAll(cleanup, 120_000);

const AC7 = tagOf('A fixture page at 1.8× the sources it cites is named by `deep doctor` with both sizes, and a page at 0.3× isn\'t. A doctor that compares the whole wiki with the whole history reads OK on this fixture and fails, naming the page');
const WORDS = ['the', 'orders', 'view', 'shows', 'each', 'line', 'with', 'its', 'customer', 'and', 'status', 'while', 'refunds', 'stay', 'apart', 'from', 'sales'];
function prose(chars: number, seed: number): string {
  let out = '';
  for (let i = seed; out.length < chars; i = (i * 7 + 3) % WORDS.length) out += `${out ? ' ' : ''}${WORDS[i]}`;
  return out.slice(0, chars).replace(/\s+$/, (m) => 'x'.repeat(m.length));
}
const SOURCE = 500;
const BIG = 900;
const SMALL = 150;
const sourceA = prose(SOURCE, 1);
const sourceB = prose(SOURCE, 2);
const claimA = prose(BIG, 3);
const claimB = prose(SMALL, 4);

interface Scene { w: World; items: Line[]; stdout: string; code: number | null }
async function scene(plant?: string): Promise<Scene> {
  const w = makeWorld();
  await withRecord(w, async (record, keep) => {
    const a = await seedSession(record, keep, 'api', w.api, [{ id: 'm1', from: 'you', text: sourceA }]);
    const b = await seedSession(record, keep, 'web', w.web, [{ id: 'm1', from: 'you', text: sourceB }]);
    for (let n = 0; n < 10; n++) await seedSession(record, keep, 'docs', w.web, [{ id: 'm1', from: 'you', text: prose(3000, n + 5) }]);
    const learned = await learnClaims(w, record, [
      { page: 'repos/api', id: 'orders-view', text: claimA, sources: [{ at: a.at('m1'), quote: sourceA }], scope: 'repo:api' },
      { page: 'repos/web', id: 'orders-view', text: claimB, sources: [{ at: b.at('m1'), quote: sourceB }], scope: 'repo:web' },
    ]);
    if (learned.dropped.length || learned.written.length !== 2) throw Error(`BLOCKED: the fixture pages weren't written: ${JSON.stringify(learned)}`);
  });
  const hub = await startHub(w, plant);
  try {
    const ran = await run(NODE, [CLI, 'doctor', '--json'], { env: childEnv(w.home, { DEEP_HUB_PLANT: plant }), cwd: REPO, timeoutMs: 120_000 });
    const items = ran.stdout.split('\n').flatMap((l) => { try { const v = JSON.parse(l) as Line; return v && typeof v === 'object' ? [v] : []; } catch { return []; } });
    return { w, items, stdout: ran.stdout, code: ran.code };
  } finally {
    await stopHub(hub);
  }
}
const scenes = new Map<string, Promise<Scene>>();
const sceneOf = (plant?: string): Promise<Scene> => {
  if (!scenes.has(plant ?? '')) scenes.set(plant ?? '', scene(plant));
  return scenes.get(plant ?? '')!;
};
const holdsNumber = (text: string, n: number): boolean => new RegExp(`(^|[^0-9.,])${n}([^0-9]|$)`).test(text);
const naming = (item: Line, page: string): boolean => new RegExp(`\\b${page.replace('/', '\\/')}(\\.md)?\\b`).test(JSON.stringify(item));

function doctorProblems(s: Scene): string[] {
  const out: string[] = [];
  const big = s.items.filter((i) => naming(i, 'repos/api'));
  if (!big.length) out.push(`deep doctor doesn't name repos/api, whose claim text (${BIG}) is 1.8× the sources it cites (${SOURCE}): ${s.items.map((i) => `${String(i.item)} ${String(i.level)}`).join(', ') || s.stdout.slice(0, 500)}`);
  else if (!big.some((i) => holdsNumber(JSON.stringify(i), BIG) && holdsNumber(JSON.stringify(i), SOURCE))) out.push(`deep doctor names repos/api without both sizes, ${BIG} and ${SOURCE}: ${JSON.stringify(big)}`);
  for (const i of s.items.filter((x) => naming(x, 'repos/web'))) out.push(`deep doctor names repos/web, whose claim text (${SMALL}) is 0.3× its sources (${SOURCE}): ${JSON.stringify(i)}`);
  return out;
}

describe(`AC7 ${AC7} deep doctor names a page that condenses nothing`, () => {
  it(`AC7 ${AC7} the page at 1.8× its sources is named with both sizes and the page at 0.3× isn't`, async () => {
    expect([sourceA.length, sourceB.length, claimA.length, claimB.length], 'the fixture sizes').toEqual([SOURCE, SOURCE, BIG, SMALL]);
    expectNoProblems(doctorProblems(await sceneOf()));
  }, 600_000);
  it(`AC7 ${AC7} a doctor that compares the whole wiki with the whole history reads OK here and fails, naming the page`, async () => {
    expectCaught(doctorProblems(await sceneOf('doctor-whole-wiki')), 'doctor-whole-wiki', 'repos/api');
  }, 600_000);
});
