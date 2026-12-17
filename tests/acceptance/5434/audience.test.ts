import { expect, it } from 'vitest';
import { briefOf, pageOf } from '../../../packages/briefs/src/index.ts';

const words = 'Make a report for the design team.';
const title = 'Prepare report';
const finance = 'the finance team';
const design = 'the design team';

function report(text: string, quote?: string) {
  const source = quote === undefined ? { default: true, cites: [] } : { cites: [{ at: 'words', quote }] };
  const brief = briefOf({
    makes: 'report',
    lines: [{ id: 'audience', field: 'for', text, ...source }],
    tasks: [{ title, serves: ['audience'] }],
  }, new Map([['words', words]]), [], words);
  if ('refused' in brief) throw new Error(brief.refused);
  return { brief, audience: brief.lines.filter(line => line.field === 'for'), page: pageOf(brief, 'Report') };
}

it('AC1 quoting “report” cannot make the finance team the requested audience or a task criterion', () => {
  const { brief, audience, page } = report(finance, 'report');
  expect.soft(audience.map(line => line.text)).not.toContain(finance);
  expect.soft(page).not.toContain(finance);
  expect.soft(brief.tasks.flatMap(task => task.criteria)).not.toContain(finance);
});

it('AC2 the design team stays on the page and supplies the criterion for Prepare report', () => {
  const { brief, audience, page } = report(design, design);
  expect(audience).toMatchObject([{ id: 'audience', text: design }]);
  expect(audience[0]?.default).not.toBe(true);
  expect(page).toContain(design);
  expect(brief.tasks).toMatchObject([{ title, criteria: [design] }]);
  expect(brief.left_out).toEqual([]);
});

it('AC3 the page marks a proposed audience as a default', () => {
  const { audience, page } = report(finance);
  expect(audience).toMatchObject([{ text: finance, default: true }]);
  expect(page).toContain(`${finance} (picked for you)`);
});

it('AC3 the brief and page explain why Prepare report was left out without a supported audience', () => {
  const { brief, page } = report(finance, 'report');
  expect.soft(brief.tasks).toEqual([]);
  expect.soft(brief.left_out).toMatchObject([{ title, why: expect.stringContaining('audience') }]);
  expect.soft(page).toMatch(/Left out: Prepare report, because .*audience/);
});
