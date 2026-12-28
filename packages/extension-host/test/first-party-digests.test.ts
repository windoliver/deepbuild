import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packageDigest } from '../src/index.js';

const PACKAGES = join(import.meta.dirname, '../..');
const stamped = readdirSync(PACKAGES, { withFileTypes: true }).filter((group) => group.isDirectory())
  .flatMap((group) => readdirSync(join(PACKAGES, group.name), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `${group.name}/${d.name}`))
  .filter((name) => existsSync(join(PACKAGES, name, 'deepbuild.json')));

describe('first-party packages', () => {
  it.each(stamped)('%s carries the digest of its files, so the installer admits it', (name) => {
    const { digest } = JSON.parse(readFileSync(join(PACKAGES, name, 'deepbuild.json'), 'utf8')) as { digest: string };
    expect(digest, `packages/${name}/deepbuild.json`).toBe(packageDigest(join(PACKAGES, name)));
  });
});
