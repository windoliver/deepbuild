import { cpSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type ChannelName = 'paseo' | 'chat' | 'email' | 'text';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const copies: string[] = [];

export function channelPackage(name: ChannelName): string {
  const dir = join(realpathSync(mkdtempSync('/tmp/dh1582b-')), name);
  copies.push(dirname(dir));
  cpSync(join(FIXTURES, name), dir, { recursive: true });
  renameSync(join(dir, 'index.ts.fixture'), join(dir, 'index.ts'));
  const file = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  manifest.digest = packageDigest(dir);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export function removeChannelPackages(): void {
  for (const dir of copies.splice(0)) rmSync(dir, { recursive: true, force: true });
}
