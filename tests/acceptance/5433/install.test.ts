import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { installAndLoad, installError, openHost, openWorld, REPO, tempDir } from '../351/helpers.ts';

const folder = join(REPO, 'packages/jobs/asset-tools');
const manifest = JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as { digest: string; checks: string[] };

it('AC1 #5433.0cf7bb61 the checked-in asset-tools manifest declares the digest of the unmodified folder', () => {
  expect(packageDigest(folder)).toBe(manifest.digest);
});

it('AC2 #5433.2a3c7464 the tracked folder installs in a fresh home and lists every declared check including asset.import', async () => {
  const host = await openHost(await openWorld());
  await installAndLoad(host, folder);
  const kinds = (await host.checks()).filter((c) => c.extension === 'deepbuild/asset-tools').map((c) => c.kind);
  expect(kinds).toContain('asset.import');
  expect(kinds.sort()).toEqual(manifest.checks.toSorted());
}, 120_000);

it('AC3 #5433.ed2ade61 changing one byte in check/pixel.d.mts causes a digest refusal before registration', async () => {
  const copy = tempDir('asset-tools');
  cpSync(folder, copy, { recursive: true });
  const packaged = packageDigest(copy);
  const file = join(copy, 'check/pixel.d.mts');
  const bytes = readFileSync(file);
  bytes.write('\t', bytes.indexOf(' '));
  writeFileSync(file, bytes);
  const changed = packageDigest(copy);
  expect(changed).not.toBe(packaged);

  const host = await openHost(await openWorld());
  const refusal = await installError(host, copy);
  expect(refusal).toMatch(/digest/i);
  expect(refusal).toContain(packaged);
  expect(refusal).toContain(changed);
  expect(await host.installed()).toEqual([]);
  expect(await host.checks()).toEqual([]);
}, 120_000);
