import { describe, expect, it } from 'vitest';
import {
  AC, ITEM, TIMEOUT, claimRepo, configureHosts, deepRun, holdsText, moduleOf, onReferenceMac, provenanceAsk, sandbox, show, useBuilds,
  type DeepRunPlanted, type Row,
} from './helpers.ts';

useBuilds(['deep-show', 'deep-logic'], () => { moduleOf(false); });

function sourcelessProblems(row: Row, ask: string): string[] {
  const problems: string[] = [];
  if (row.result !== 'BLOCKED') problems.push(`the logic.provenance row on ${ITEM}, a program with no source, is ${row.result}, not BLOCKED`);
  if (!holdsText(row.raw, ask)) problems.push(`the row doesn't carry #932's ask for ${ITEM}, ${JSON.stringify(ask)}: ${show(row.raw)}`);
  return problems;
}

function sourcelessRow(planted?: DeepRunPlanted): { row: Row; ask: string } {
  onReferenceMac();
  const box = sandbox();
  configureHosts(box, ['macos-arm64', 'linux-x86_64']);
  const claim = claimRepo(box);
  const program = moduleOf(false);
  const ask = provenanceAsk(box, program, null, claim);
  expect(ask, '#932\'s ask names the item').toContain(ITEM);
  return { row: deepRun(box, program, null, claim, planted), ask };
}

describe(`${AC[2]} a logic.provenance requirement on a program with no source is BLOCKED in deep_run`, () => {
  it(`${AC[2]} a requirement on a program with no source is BLOCKED in deep_run with #932's ask, never PASS`, () => {
    const { row, ask } = sourcelessRow();
    expect(sourcelessProblems(row, ask), 'BLOCKED with #932\'s ask').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} a planted check that passes a program with no source (provenance_passes_sourceless) fails that judgement, naming the item`, () => {
    const { row, ask } = sourcelessRow('provenance_passes_sourceless');
    const problems = sourcelessProblems(row, ask);
    expect(problems.length, `the planted check is caught: ${show(row.raw)}`).toBeGreaterThan(0);
    expect(problems.join('\n'), 'the failure names the item').toContain(ITEM);
  }, TIMEOUT);
});
