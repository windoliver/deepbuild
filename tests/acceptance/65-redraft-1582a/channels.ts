import { cpSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type ChannelName = 'paseo' | 'chat' | 'email' | 'text';
const CHANNEL_PACKAGES = fileURLToPath(new URL('./fixtures/channels/', import.meta.url));

export function channelPackage(name: ChannelName, parent: string): string {
  const dir = join(parent, name);
  cpSync(join(CHANNEL_PACKAGES, name), dir, { recursive: true });
  renameSync(join(dir, 'index.ts.fixture'), join(dir, 'index.ts'));
  const file = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  manifest.digest = packageDigest(dir);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}
