import { cpSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ActionResult, ExtensionHost, HttpClient } from '../../../packages/extension-host/src/index.ts';
import { host, memoryStore, tempDir, YOU, type World } from '../365/helpers.ts';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const HERALD_ID = 'test/herald';
export const NEWS = 'ext.herald.news';

export async function heraldPackage(): Promise<string> {
  const dir = tempDir('pkg-herald');
  cpSync(join(FIXTURES, 'herald'), dir, { recursive: true });
  for (const name of readdirSync(dir)) if (name.endsWith('.fixture')) renameSync(join(dir, name), join(dir, name.slice(0, -'.fixture'.length)));
  const manifestPath = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
  const { packageDigest } = await host();
  manifest.digest = packageDigest(dir);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export async function openHostReleasing(w: World, id: string, from: string, http: HttpClient): Promise<ExtensionHost> {
  const { openExtensionHost, packageDigest } = await host();
  const h = await openExtensionHost({
    record: w.record, supervisor: w.sup, trust: w.trust, home: w.home, now: w.clock.now, asks: w.asks, secrets: memoryStore(),
    release: [{ id, version: '1.0.0', digest: packageDigest(from) }], http,
  });
  await h.ready();
  return h;
}

export const openHostWithHeraldReleased = (w: World, from: string): Promise<ExtensionHost> =>
  openHostReleasing(w, HERALD_ID, from, async () => { throw Error('no outside call in this test'); });

export interface Announced { key: string; sent?: string; refused?: string }

export async function announce(h: ExtensionHost, subscription: string, keys: string[], together: boolean, request: string): Promise<Announced[]> {
  const result: ActionResult = await h.callAction({
    action: 'ext.herald.announce', target: { handle: `ext:${HERALD_ID}`, version: '1.0.0' }, input: { subscription, keys, together }, caller: YOU, request,
  });
  if (result.status !== 'done') throw Error(`ext.herald.announce didn't run: ${JSON.stringify(result)}`);
  return (result.output as { results: Announced[] }).results;
}
