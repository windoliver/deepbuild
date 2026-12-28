import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import type { CheckResult, CheckSpec } from '@deepbuild/conformance';
import type { KindsOptions } from '../src/checks-port.js';
import { openKinds } from '../src/kinds.js';

const unused = async (): Promise<never> => { throw Error('an asset.import run starts no runner job'); };
const ctx = { checkout: '', deadline: 60_000, now: Date.now };
const of = { claim: 'claim:01', task: 'task:01', agent: 'an agent', transcript: undefined, route: null };
const passed: CheckResult = { outcome: 'passed', testsRun: 1, failures: [], evidence: [], read: [], mask: null };

function store(files: Record<string, string>): { root: string; sha: Record<string, string> } {
  const root = mkdtempSync(join(tmpdir(), 'deep-asset-import-'));
  const sha: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) {
    const h = createHash('sha256').update(text).digest('hex');
    mkdirSync(join(root, h.slice(0, 2)), { recursive: true });
    writeFileSync(join(root, h.slice(0, 2), h.slice(2)), text);
    sha[name] = h;
  }
  return { root, sha };
}
const b64 = (text: string): string => Buffer.from(text).toString('base64');

it('a definition\'s asset.import imports each file on its tool as an import.headless job and hands the plug-in each report and log', async () => {
  const { root, sha } = store({ glb: 'the glb', report: '{"meshes":[]}', log: 'imported' });
  const ran: Record<string, unknown>[] = [];
  const jobs = {
    list: () => ({ kinds: [{ kind: 'import.headless' }] }),
    run: async (args: Record<string, unknown>) => { ran.push(args); return { status: 'done', outputs: { report: { sha256: sha.report }, log: { sha256: sha.log } } }; },
  };
  const asked: CheckSpec[] = [];
  const host = { runCheck: async (_kind: string, given: CheckSpec) => { asked.push(given); return passed; } };
  const kinds = await openKinds({ submit: unused, wait: unused, cancel: unused, store: '', evidence: root, extensions: () => host, jobs: () => jobs } as unknown as KindsOptions);
  const spec = { kind: 'asset.import', runner: 'deepbuild/asset-tools', inputs: [], depth: 'unit', oracle: 'code', contract: null, tool: 'an-importer@1.0.0', files: [sha.glb] } as unknown as CheckSpec;
  expect(kinds.reaches('asset.import', 'definition')).toBe(true);
  expect(await kinds.run(spec, ctx, of)).toEqual(passed);
  expect(ran).toEqual([{ op: 'run', kind: 'import.headless', tool: 'an-importer@1.0.0', params: '{}', inputs: [{ name: 'file', sha256: sha.glb }] }]);
  expect((asked[0] as unknown as { imports: unknown }).imports).toEqual([{ file: b64('the glb'), report: b64('{"meshes":[]}'), log: b64('imported') }]);
});

it('an import BLOCKED on its runner leaves asset.import BLOCKED with that cause, and with the plug-in off it names deepbuild/asset-tools', async () => {
  const { root, sha } = store({ glb: 'the glb' });
  const jobs = { list: () => ({ kinds: [{ kind: 'import.headless' }] }), run: async () => ({ status: 'BLOCKED', cause: 'no runner plug-in that holds an-importer@1.0.0 is installed' }) };
  const host = { runCheck: async () => passed };
  const spec = { kind: 'asset.import', runner: 'deepbuild/asset-tools', inputs: [], depth: 'unit', oracle: 'code', contract: null, tool: 'an-importer@1.0.0', files: [sha.glb] } as unknown as CheckSpec;
  const blocked = await (await openKinds({ submit: unused, wait: unused, cancel: unused, store: '', evidence: root, extensions: () => host, jobs: () => jobs } as unknown as KindsOptions)).run(spec, ctx, of);
  expect(blocked.outcome).toBe('missing');
  expect(blocked.failures[0]!.message).toMatch(/^BLOCKED: .*no runner plug-in that holds an-importer@1\.0\.0/);

  const off = await (await openKinds({ submit: unused, wait: unused, cancel: unused, store: '', evidence: root, extensions: () => undefined, jobs: () => ({ list: () => ({ kinds: [] }), run: unused }) } as unknown as KindsOptions)).run(spec, ctx, of);
  expect(off.outcome).toBe('missing');
  expect(off.failures[0]!.message).toMatch(/^BLOCKED: .*asset\.import.*deepbuild\/asset-tools/);
});
