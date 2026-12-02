import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { TILESETS, flipsMap, missingMap, scriptMap, tilesetImage } from './fixtures.ts';
import { AC, REPO, TIMEOUT, done, judgeOnce, openWorld, plant, refusalOf, runMap, said, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);
const must = <T>(v: T | string, what: string): T => { expect(typeof v === 'string' ? v : '', what).toBe(''); return v as T; };
const LIMIT_MS = 5_000;
const ID = AC[3].split(' ')[1]!;

describe(`${AC[3]} each fixture imports in under 5 s on a fit reference Mac, and a document with no import gains no work against the merge base`, () => {
  it('flips.tmx, script.tmx and missing.tmx each answer within 5 s of the call, a cache miss, judged once each', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const ground = tilesetImage(TILESETS[0]!);
    const runs = [
      { name: 'flips.tmx', bytes: flipsMap(), images: { 'ground.png': ground, 'props.png': tilesetImage(TILESETS[1]!) }, ends: 'done' },
      { name: 'script.tmx', bytes: scriptMap(), images: { 'ground.png': ground }, ends: 'done' },
      { name: 'missing.tmx', bytes: missingMap(), images: { 'ground.png': ground }, ends: 'refused' },
    ];
    const verdicts: string[] = [];
    let inconclusive = '';
    for (const r of runs) {
      const ran = must(await runMap(world, { name: r.name, bytes: r.bytes }, r.images), `a reply for ${r.name}`);
      const ended = r.ends === 'done' ? done(ran.outcome) : refusalOf(ran.outcome).refused;
      expect(ended, `${r.name} ends ${r.ends}: ${ran.outcome.text.slice(0, 600)}`).toBe(true);
      expect((ran.outcome.value['receipt'] as { cache?: unknown } | undefined)?.cache ?? 'miss', `${r.name}'s timed run is a cache miss`).toBe('miss');
      const verdict = await judgeOnce(ran.ms, LIMIT_MS);
      console.log(`${AC[3]} ${r.name}: ${verdict.reason}`);
      if (verdict.status === 'FAIL') verdicts.push(`${r.name}: ${verdict.reason}`);
      if (verdict.status === 'INCONCLUSIVE') inconclusive ||= verdict.reason;
    }
    expect(verdicts, 'no fixture is over the budget').toEqual([]);
    expect(inconclusive, 'the readings count only on a fit reference Mac').toBe('');
  }, TIMEOUT);

  it('planted waits_past_budget: the importer that answers after 6 s qualifies and is listed, and its timed import of flips.tmx reads over 5 s and is never judged PASS', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const p = await plant(world, 'waits_past_budget');
    expect(p.problem).toBe('');
    expect(p.install?.code, `the slow importer installs, as its outputs are right: ${said(p.install).slice(-800)}`).toBe(0);
    expect(p.listed, 'and deep_job lists it').toContain(p.tool);
    const ran = must(await runMap(world, { name: 'flips.tmx', bytes: flipsMap() }, { 'ground.png': tilesetImage(TILESETS[0]!), 'props.png': tilesetImage(TILESETS[1]!) }, p.tool), 'a reply');
    expect(done(ran.outcome), `its import is done: ${ran.outcome.text.slice(0, 600)}`).toBe(true);
    expect(ran.ms, 'the timed run waits for the tool itself').toBeGreaterThan(LIMIT_MS);
    expect((await judgeOnce(ran.ms, LIMIT_MS)).status, 'and is never judged within the budget').not.toBe('PASS');
  }, TIMEOUT);

  it(`the perf lane has a task whose criteria name ${ID}, measuring a document with no import, and the budgets are valid against the merge base's`, async () => {
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { validateBudgets(current: unknown, base: unknown): void };
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as { tasks: { id: string; criteria?: string[]; initialReason?: string; changeReason?: string }[] };
    const mine = current.tasks.filter((t) => (t.criteria ?? []).includes(ID) || new RegExp(`${ID.replace('.', '\\.')}\\b`).test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`));
    expect(mine.map((t) => t.id), `benchmarks/budgets.json has a task for ${ID}`).not.toEqual([]);
    expect(mine.some((t) => /no import/i.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`)), `one of them says it measures a document with no import: ${mine.map((t) => t.initialReason).join(' | ')}`).toBe(true);
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
    expect(() => bench.validateBudgets(current, JSON.parse(execFileSync('git', ['show', `${base}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8' })))).not.toThrow();
  }, TIMEOUT);
});
