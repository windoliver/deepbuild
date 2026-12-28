import { beforeAll, describe, expect, it } from 'vitest';
import { AC, boardDoc, brief, checkDoc, done, importLayer, importMissing, importScript, judgeOnce, mergeBase, openWorld, tempDir, TIMEOUT, type Timed, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);
const must = <T>(v: T | string, what: string): T => { expect(typeof v === 'string' ? v : '', what).toBe(''); return v as T; };
const LIMIT_MS = 5_000;

describe(`${AC[3]} each fixture imports in under 5 s on a fit reference Mac, and a document with no import gains no work against the merge base`, () => {
  it('one timed import of each fixture, a cache miss, judged once', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const runs: [string, () => Promise<Timed | string>][] = [
      ['map.tmx Ground', () => importLayer(world, 'Ground')], ['map.tmx Top', () => importLayer(world, 'Top')],
      ['script.tmx', () => importScript(world)], ['error.tmx', () => importMissing(world)],
    ];
    const slowest = { name: '', ms: -1 };
    for (const [name, go] of runs) {
      const ran = must(await go(), `a reply for ${name}`);
      const status = ran.outcome.value['status'];
      expect(['done', 'refused', 'failed'], `${name} gives an answer: ${brief(ran.outcome.value)}`).toContain(status);
      if (done(ran.outcome)) expect(ran.outcome.value['receipt']?.['cache'], `${name} ran its tool`).toBe('miss');
      if (ran.ms > slowest.ms) Object.assign(slowest, { name, ms: ran.ms });
    }
    const verdict = await judgeOnce(slowest.ms, LIMIT_MS);
    expect(verdict.status, `the slowest, ${slowest.name}: ${verdict.reason}`).toBe('PASS');
  }, TIMEOUT);

  it('a document with no import checks to the same reply here and at the merge base, its time judged once against the merge base\'s', async () => {
    const base = mergeBase();
    expect(base.startsWith('INCONCLUSIVE:') || base.startsWith('BLOCKED:') ? base : '', 'a merge base checkout').toBe('');
    const evidence = tempDir();
    const doc = boardDoc();
    const here = must(checkDoc(doc, evidence), 'the check here');
    const there = must(checkDoc(doc, evidence, base), 'the check at the merge base');
    expect(here.reply['ok'], `the document passes here: ${brief(here.reply)}`).toBe(true);
    expect(here.stdout, 'the same reply, byte for byte, as the merge base gives').toBe(there.stdout);
    const verdict = await judgeOnce(here.ms, there.ms * 1.1 + 50);
    expect(verdict.status, `a check of a document with no import, against the merge base's ${Math.round(there.ms)} ms: ${verdict.reason}`).toBe('PASS');
  }, TIMEOUT);
});
