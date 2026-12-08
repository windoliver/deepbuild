import { describe, expect, it } from 'vitest';
import { AC2, PLUGIN, TIMEOUT, deepShowBuild, deepShowRun, evidenceDir, show, type Line } from './helpers.ts';

const DOC = '01JB74D0000000000000000001';
const CLAIM = 'claim:01JB74C0000000000000000001';
const REQ = 'req:01JB74Q0000000000000000001';
const SESSION = 'sess-alpha';

const text = (id: string, words: string, y: number, order: string): Line =>
  ({ id, kind: 'text@1', name: words, order, layer: 'you-main', params: { text: words, font: 'body', size: 13, box: { w: 240, h: 20 } }, at: { pos: [16, y, 0] } });
const board: Line = {
  format: 1, profile: 'board', title: 'Chest import', description: 'The chest as you brought it in.', size: [640, 360],
  layers: { 'you-main': { writer: 'you:you', title: 'You', order: 'a0' } },
  items: { 'you.title': text('you.title', 'Chest import', 16, 'a0'), 'you.note': text('you.note', 'Converted from chest.stl', 48, 'a1') },
};

function verdictOn(bin: string, check: Line): Line {
  const [verdict] = deepShowRun(bin, {
    evidence: evidenceDir(),
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: chest import', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1000 }],
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'main', document: board } },
    claims: { [CLAIM]: { session: SESSION, deliverables: [DOC], requirements: [{ id: REQ, check }] } },
    calls: [{ call: 'verdict', claim: CLAIM }],
  });
  return verdict!;
}

describe(`${AC2} with the asset-tools plug-in off, a check input naming asset.import is BLOCKED naming the plug-in`, () => {
  it(`${AC2} a claim's check input naming asset.import, in a canvas build without the asset-tools plug-in, is BLOCKED with module_missing naming asset.import and ${PLUGIN}, never PASS`, () => {
    const bin = deepShowBuild();
    const verdict = verdictOn(bin, { kind: 'asset.import' });
    const row = (verdict.requirements as Line[] | undefined)?.find((r) => r.id === REQ);
    expect(row, `the verdict has a row for the asset.import requirement: ${show(verdict)}`).toBeDefined();
    expect(row!.result, `the requirement whose check input names asset.import ran with the plug-in off and is ${row!.result}, not BLOCKED: ${show(row)}`).toBe('BLOCKED');
    const named = (row!.blocked as Line[] | undefined ?? []).filter((b) => b.code === 'module_missing' && b.kind === 'asset.import');
    expect(named.map((b) => b.plugin), `the BLOCKED names module_missing for asset.import and the plug-in ${PLUGIN}: ${show(row!.blocked)}`).toEqual([PLUGIN]);
    expect(verdict.result, `the claim whose requirement names asset.import is never PASS: ${show(verdict)}`).not.toBe('PASS');
  }, TIMEOUT);
});
