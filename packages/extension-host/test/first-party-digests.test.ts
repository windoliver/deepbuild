import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packageDigest } from '../src/index.js';

const JOBS = join(import.meta.dirname, '../../jobs');
const stamped = readdirSync(JOBS).filter((name) => existsSync(join(JOBS, name, 'deepbuild.json')));

describe('first-party job packages', () => {
  it.each(stamped)('jobs/%s carries the digest of its files, so the installer admits it', (name) => {
    const { digest } = JSON.parse(readFileSync(join(JOBS, name, 'deepbuild.json'), 'utf8')) as { digest: string };
    expect(digest, `packages/jobs/${name}/deepbuild.json`).toBe(packageDigest(join(JOBS, name)));
  });
});
