import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import type { CheckResult, CheckSpec } from '@deepbuild/conformance';
import type { KindsOptions } from '../src/checks-port.js';
import { openKinds } from '../src/kinds.js';

const unused = async (): Promise<never> => { throw Error('a sprite.cast run starts no runner job'); };
const passed: CheckResult = { outcome: 'passed', testsRun: 1, failures: [], evidence: [], read: [], mask: null };
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

it('a sprite.cast input hands the asset-tools plug-in each sprite it names by hash from the evidence store, and leaves out one the store lacks', async () => {
  const root = mkdtempSync(join(tmpdir(), 'deep-sprite-cast-'));
  for (const text of ['the hero', 'the mage']) {
    mkdirSync(join(root, sha256(text).slice(0, 2)), { recursive: true });
    writeFileSync(join(root, sha256(text).slice(0, 2), sha256(text).slice(2)), text);
  }
  const asked: { kind: string; given: CheckSpec }[] = [];
  const host = { runCheck: async (kind: string, given: CheckSpec) => { asked.push({ kind, given }); return passed; } };
  const kinds = await openKinds({ submit: unused, wait: unused, cancel: unused, store: '', evidence: root, extensions: () => host } as unknown as KindsOptions);
  const sprites = { hero: sha256('the hero'), mage: sha256('the mage'), dragon: sha256('a dragon no job stored') };
  const spec = { kind: 'sprite.cast', runner: 'deepbuild/asset-tools', inputs: [], depth: 'unit', oracle: 'code', contract: null, sprites, reference: 'hero', heights: { mage: 1, dragon: 2 } } as unknown as CheckSpec;
  expect(await kinds.run(spec, { checkout: '', deadline: 60_000, now: Date.now }, { claim: 'claim:01', task: 'task:01', agent: 'an agent', transcript: undefined, route: null })).toEqual(passed);
  expect(asked.map((a) => a.kind)).toEqual(['sprite.cast']);
  expect((asked[0]!.given as unknown as { images: unknown }).images).toEqual({ [sprites.hero]: Buffer.from('the hero').toString('base64'), [sprites.mage]: Buffer.from('the mage').toString('base64') });
});
