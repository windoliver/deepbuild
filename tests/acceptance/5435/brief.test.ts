import { expect, it } from 'vitest';
import { briefOf, pageOf, type Brief } from '../../../packages/briefs/src/index.ts';

function reportBrief(id: string) {
  const words = 'Make a report for the design team.';
  return briefOf({
    makes: 'report',
    lines: [{ id, field: 'proves', text: 'report', cites: [{ at: 'words', quote: 'report' }] }],
    promises: [{ line: id, kind: 'document' }],
    tasks: [{ title: 'Prepare report', serves: [id] }],
  }, new Map([['words', words]]), [], words);
}

function expectReport(brief: Brief) {
  expect(new Set(brief.lines.map(line => line.id)).size).toBe(brief.lines.length);
  const proof = brief.lines.find(line => line.field === 'proves');
  expect(proof).toMatchObject({ text: 'report', cites: [{ at: 'words', quote: 'report' }] });
  expect(brief.tasks).toMatchObject([{ title: 'Prepare report', serves: [proof?.id], criteria: ['report'] }]);
  expect(brief.promises).toMatchObject([{ line: proof?.id, kind: 'document' }]);
  expect(brief.lines.find(line => line.field === 'for')).toMatchObject({ default: true, text: 'You, the person who asked.' });

  const page = pageOf(brief, 'Design team');
  expect(page).toContain('Prepare report');
  expect(page).toContain('You, the person who asked.');
  expect(page.split('\n').filter(line => line.includes('document check'))).toEqual([expect.stringMatching(/^- report\b/)]);
}

it('keeps the task criterion and document promise on the proof with unique IDs or names default:for in the refusal', () => {
  const result = reportBrief('default:for');
  if ('refused' in result) expect(result.refused).toContain('default:for');
  else expectReport(result);
});

it('renders the same task, default audience and checked proof with a distinct submitted ID', () => {
  const result = reportBrief('report-proof');
  if ('refused' in result) return expect.fail(result.refused);
  expectReport(result);
});
