import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NODE, REPO } from '../16/helpers.ts';
import { allEvents, apply, expectState, openWorld, removeRoots, said, sliceText, startSession, tempRoot } from '../62/helpers.ts';

afterEach(removeRoots);

interface Ran62 { code: number | null; titles: { title: string; status: string }[]; output: string }
function run62(pattern: string): Ran62 {
  const report = join(tempRoot('deep-3396-'), 'report.json');
  const r = spawnSync(NODE, [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', 'tests/acceptance/62/evidence.test.ts', '-t', pattern, '--reporter=json', `--outputFile=${report}`], { cwd: REPO, encoding: 'utf8', timeout: 300_000, env: { ...process.env, NO_COLOR: '1' } });
  let titles: Ran62['titles'] = [];
  try {
    const json = JSON.parse(readFileSync(report, 'utf8')) as { testResults: { assertionResults: { title: string; status: string }[] }[] };
    titles = json.testResults.flatMap((t) => t.assertionResults.map((a) => ({ title: a.title, status: a.status })));
  } catch { titles = []; }
  return { code: r.status, titles, output: `${r.stdout}\n${r.stderr}`.slice(-3000) };
}

describe('#3396.1b758bdf a hub with one person reads and keeps quotes as #62 has it', () => {
  it('#3396.1b758bdf #62\'s test that a quote not at its handle is refused passes unchanged, and the one-person record keeps a quote beside its handle', async () => {
    const r = run62('AC10');
    const ac10 = r.titles.filter((t) => t.title.startsWith('AC10'));
    expect(ac10.length, `#62's AC10 test ran: ${r.output}`).toBeGreaterThan(0);
    expect(ac10.every((t) => t.status === 'passed') && r.code === 0, `#62's AC10 test passes unchanged: ${JSON.stringify(ac10)}; exit ${r.code}; ${r.output}`).toBe(true);

    const w = await openWorld();
    const quote = 'the shop tests need PGPORT 6543 or the seed step times out';
    const s = await startSession(w, 'shop', [{ id: 'm1', from: 'you', text: quote }]);
    const evidence = [{ at: said(s, 'm1'), quote }];
    const id = await apply(w, { target: 'slice:shop-db', diff: '+ shop tests: PGPORT 6543', evidence, scope: `session:${s}` });
    const row = await expectState(w, id, 'applied', 'a one-person change whose quote is at its handle');
    expect(JSON.parse(String(row.evidence)), 'the layer keeps the handle and the quote as recorded').toEqual(evidence);
    const event = (await allEvents(w.record)).find((e) => e.id === id);
    expect((event?.data as { evidence?: unknown } | undefined)?.evidence, 'the record\'s event keeps the quote beside its handle').toEqual(evidence);
    expect(await sliceText(w, s)).toContain('shop tests: PGPORT 6543');
    await w.record.close();
  }, 400_000);
});
