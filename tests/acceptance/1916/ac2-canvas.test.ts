import { describe, expect, it } from 'vitest';
import { chest, glbOf } from './chest.ts';
import { AC, ASSET_TOOLS_ID, TIMEOUT, deepShow, ok, proof, putEvidence, runShow, show, tempDir, type Line } from './helpers.ts';

const FULL = 'full';
const PLANTED = 'full,test-asset-import-in-canvas';
const SESSION = 'sess-alpha';
const SESSIONS: Line = { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: asset imports', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: Line[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }, { pid: 3002, ppid: 3000, start: 3_000 }];
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;

async function built(features: string): Promise<string> {
  const bin = await deepShow(features);
  ok(bin.startsWith('BLOCKED:') ? bin : '', `deep-show builds with the features ${features}`);
  return bin;
}

function assetImportRow(bin: string, what: string): Line {
  const evidence = tempDir();
  const sha = putEvidence(evidence, glbOf(chest()));
  const doc = ulid('01JB1916D', 1);
  const document = {
    format: 1, profile: 'scene', title: 'Chest', description: 'The converted chest, held to its outside imports.', size: [480, 360],
    requires: { modules: { scene3d: '^1' } }, layers: { 'you-main': { writer: 'you:you', title: 'You', order: 'a0' } },
    items: { chest: { id: 'chest', kind: 'mesh.asset@1', name: 'Chest', order: 'a0', layer: 'you-main', params: { sha256: sha, node: 0, paint: { fill: { role: 'accent' } } } } },
  };
  const claim = `claim:${ulid('01JB1916C', 1)}`;
  const req = `req:${ulid('01JB1916Q', 1)}`;
  const [v] = runShow(bin, {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [doc]: { panel: 'main', document } },
    claims: { [claim]: { session: SESSION, deliverables: [doc], requirements: [{ id: req, check: { kind: 'asset.import', tool: 'free-importer@4.3.0', files: [sha] } }] } },
    calls: [{ call: 'verdict', claim }],
  }, what);
  const row = (Array.isArray(v?.requirements) ? (v!.requirements as Line[]) : []).find((r) => r.id === req);
  if (!row) return expect.fail(`${what}: the verdict has no row for the asset.import requirement: ${show(v, 2000)}`);
  return { ...row, verdict: v!.result ?? v!.outcome };
}

function notTheCoreBlock(row: Line): string[] {
  const findings: string[] = [];
  if (row.result !== 'BLOCKED') findings.push(`asset.import's requirement reads ${String(row.result)}, not BLOCKED`);
  const blocked = Array.isArray(row.blocked) ? (row.blocked as Line[]) : [];
  const core = blocked.find((b) => b.code === 'module_missing' && b.kind === 'asset.import');
  if (!core) findings.push(`asset.import's requirement carries no module_missing block naming the kind asset.import: ${show(row.blocked ?? null, 600)}`);
  else if (core.plugin !== ASSET_TOOLS_ID) findings.push(`asset.import's module_missing block names the plug-in ${show(core.plugin ?? null)}, not ${ASSET_TOOLS_ID}`);
  if (row.verdict === 'PASS') findings.push('asset.import\'s claim reads PASS');
  return findings;
}

describe(`${AC[2]} in the canvas, a document check naming asset.import is BLOCKED by the core naming the plug-in, and a planted build that registers it in a canvas module is caught`, () => {
  it(`${AC[2]} deep-show with the full module set answers a requirement whose check is asset.import BLOCKED with module_missing naming asset.import and ${ASSET_TOOLS_ID}, never PASS`, async () => {
    const row = assetImportRow(await built(FULL), 'the full module set');
    proof('ac2-canvas.json', row);
    expect(notTheCoreBlock(row), show(row, 2000)).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} the planted build that registers asset.import in a canvas module answers in place of the core's BLOCKED, and the same reading fails naming asset.import`, async () => {
    const row = assetImportRow(await built(PLANTED), 'the planted test-asset-import-in-canvas build');
    proof('ac2-canvas-planted.json', row);
    const findings = notTheCoreBlock(row);
    expect(findings.length, `the planted build's answer is caught: ${show(row, 2000)}`).toBeGreaterThan(0);
    expect(findings.join('\n'), 'the failure names the kind').toContain('asset.import');
  }, TIMEOUT);
});
