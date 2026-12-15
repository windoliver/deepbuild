import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runScenario, scenario, scratch, useShow, type JsonObject } from './helpers.ts';

const show = useShow();
const KIND = 't2133.box@1';
const OUTSIDE_MARKER = 'outside-the-pack-folder-2133';

function packIn(root: string, manifestExtra: JsonObject): string {
  const dir = join(root, 't2133-1.0.0');
  mkdirSync(dir, { recursive: true });
  const manifest = { name: 't2133', version: '1.0.0', license: 'Apache-2.0', description: 'The #2133 acceptance pack.', requires: { core: '>=0.0.0' }, ...manifestExtra };
  writeFileSync(join(dir, 'pack.json'), `${JSON.stringify(manifest)}\n`);
  return dir;
}

function install(dir: string): JsonObject {
  const [reply] = runScenario(show(), scenario(scratch('evidence'), [{ call: 'install_pack', id: 'test2133/t2133', dir }]));
  return reply!;
}

const issuesOf = (reply: JsonObject): JsonObject[] => (reply['issues'] as JsonObject[] | undefined) ?? [];
const refusedAt = (reply: JsonObject, path: string): boolean => issuesOf(reply).some((i) => i['code'] === 'ref_unresolved' && i['path'] === path);

describe('#2133 a pack reads its recipe and asset files only from inside its own folder', () => {
  it('a recipe named ../pack.json is refused ref_unresolved at recipes/<kind> and the file outside is never read', () => {
    const root = scratch('pack');
    writeFileSync(join(root, 'pack.json'), `${JSON.stringify({ steps: [], marker: OUTSIDE_MARKER })}\n`);
    const reply = install(packIn(root, { recipes: { [KIND]: '../pack.json' } }));
    expect(reply['outcome'], JSON.stringify(reply).slice(0, 1500)).toBe('refused');
    expect(refusedAt(reply, `recipes/${KIND}`), `ref_unresolved at recipes/${KIND}: ${JSON.stringify(issuesOf(reply)).slice(0, 1500)}`).toBe(true);
    expect(JSON.stringify(reply)).not.toContain(OUTSIDE_MARKER);
  });

  it('an asset whose path is absolute and outside the folder is refused ref_unresolved at assets/0 although its sha256 and size match', () => {
    const root = scratch('pack');
    const bytes = Buffer.from(`${OUTSIDE_MARKER}\n`);
    const outside = join(root, 'outside.bin');
    writeFileSync(outside, bytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const reply = install(packIn(root, { assets: [{ path: outside, sha256, size: bytes.length, license: 'CC0-1.0' }] }));
    expect(reply['outcome'], JSON.stringify(reply).slice(0, 1500)).toBe('refused');
    expect(refusedAt(reply, 'assets/0'), `ref_unresolved at assets/0: ${JSON.stringify(issuesOf(reply)).slice(0, 1500)}`).toBe(true);
    expect(JSON.stringify(reply)).not.toContain(Buffer.from(OUTSIDE_MARKER).toString('hex'));
  });

  it('planted twin: the same recipe file inside the folder is read, so no ref_unresolved at recipes/<kind>', () => {
    const root = scratch('pack');
    const dir = packIn(root, { recipes: { [KIND]: 'box@1.json' } });
    writeFileSync(join(dir, 'box@1.json'), `${JSON.stringify({ steps: [], marker: OUTSIDE_MARKER })}\n`);
    const reply = install(dir);
    expect(refusedAt(reply, `recipes/${KIND}`), JSON.stringify(reply).slice(0, 1500)).toBe(false);
  });
});
