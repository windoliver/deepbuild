import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC2, TIMEOUT, deepShow, documentScenario, show, showRun, tempDir } from './helpers.ts';

const FEATURES = process.env.DEEP_1916D_SHOW_FEATURES ?? 'full';
const DOC = 'doc:01JB1916D00000000000000001';
const CLAIM = 'claim:01JB1916D00000000000000001';
const REQUIREMENT = 'req:01JB1916D00000000000000001';
const BOARD = {
  format: 1, profile: 'board', title: 'Bracket sheet', description: 'An empty board whose claim asks for an asset import check, for the #1916 suite.', size: [320, 200],
  items: {},
};

describe(`${AC2} with the asset-tools plug-in off, a check input naming asset.import is BLOCKED, naming the plug-in`, () => {
  it(`${AC2} a claim's check input naming asset.import, judged by the canvas with no plug-in loaded, is BLOCKED with module_missing naming asset.import and deepbuild/asset-tools, never PASS`, () => {
    const evidence = join(tempDir(), 'evidence');
    mkdirSync(evidence);
    const replies = showRun(deepShow(FEATURES), documentScenario(evidence, DOC, BOARD, CLAIM, REQUIREMENT, { kind: 'asset.import' }));
    const presented = replies[0]!;
    expect(presented.outcome, `deep_show presents the board: ${show(presented)}`).toBe('presented');
    const verdict = replies[1]!;
    const row = (Array.isArray(verdict.requirements) ? verdict.requirements : []).find((r: { id?: string }) => r.id === REQUIREMENT);
    expect(row, `the verdict has a row for the requirement: ${show(verdict)}`).toBeDefined();
    expect(row.result, `the asset.import requirement, with deepbuild/asset-tools off, is BLOCKED, never PASS (build --features ${FEATURES}): ${show(row)}`).toBe('BLOCKED');
    expect(row.blocked, `it is blocked naming the kind asset.import and the plug-in deepbuild/asset-tools: ${show(row)}`).toEqual([expect.objectContaining({ code: 'module_missing', kind: 'asset.import', plugin: 'deepbuild/asset-tools' })]);
    expect(verdict.result, `the claim's verdict isn't PASS: ${show(verdict)}`).not.toBe('PASS');
  }, TIMEOUT);
});
