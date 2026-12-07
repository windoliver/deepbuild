import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { AC, showBinary } from './core.mjs';
import { playAll } from './replies.mjs';

const BASE = JSON.parse(readFileSync(new URL('./fixtures/base-replies.json', import.meta.url), 'utf8'));

beforeAll(() => { showBinary(); }, 900_000);

describe(`${AC[3]} every render-back and deep_query reply equals the merge base's`, () => {
  it(`${AC[3]} over #393's, #806's and #2896's scenarios on deep-show canvas, every render-back and deep_query reply's issues, snapshot hashes and rows equal those the merge base ${BASE.base.slice(0, 9)} answered`, async () => {
    const now = await playAll();
    const replies = now.reduce((n, s) => n + s.replies.length, 0);
    console.log(`${AC[3]} ${now.length} scenarios, ${replies} render-back and deep_query replies, against ${BASE.scenarios.reduce((n, s) => n + s.replies.length, 0)} recorded at the merge base`);
    if (!replies) throw Error('BLOCKED: no render-back or deep_query was played, so no reply was compared');
    expect(now.map((s) => s.name), 'the scenarios played').toEqual(BASE.scenarios.map((s) => s.name));
    for (let i = 0; i < now.length; i++) expect(now[i].replies, `the render-back and deep_query replies on ${now[i].name}`).toEqual(BASE.scenarios[i].replies);
  }, 1_080_000);
});
