import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, createHash, sign } from 'node:crypto';
import { mkdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, REPO, cleanup, makeWorld, requireWindows } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

describe('#1355 an update on Windows', () => {
  it('#1355 a signed release unpacks into its version folder and current names it, and the next one takes current over', async () => {
    requireWindows();
    const w = makeWorld();
    const { installVersion } = await import(pathToFileURL(join(REPO, 'packages', 'hub', 'dist', 'installer.js')).href) as { installVersion(release: Record<string, unknown>): Promise<{ version: string }> };
    const keys = generateKeyPairSync('ed25519');
    const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const released = (version: string): Record<string, unknown> => {
      const tree = join(w.dir, `tree-${version}`);
      mkdirSync(join(tree, 'bin'), { recursive: true });
      writeFileSync(join(tree, 'bin', 'which.txt'), version);
      const packed = join(w.dir, `${version}.tgz`);
      const tar = spawnSync(join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe'), ['-czf', packed, '-C', tree, '.'], { windowsHide: true });
      expect(tar.status, 'the release was packed').toBe(0);
      const archive = readFileSync(packed);
      const manifest = Buffer.from(JSON.stringify({ version, sha256: createHash('sha256').update(archive).digest('hex') }));
      return { home: w.root, archive, manifest, signature: sign(null, manifest, keys.privateKey), publicKey };
    };
    const current = join(w.root, 'versions', 'current');
    const names = (): [string, string] => [basename(readlinkSync(current)), readFileSync(join(current, 'bin', 'which.txt'), 'utf8')];
    await installVersion(released('1.0.0'));
    expect(names(), 'current names the first release, and holds its files').toEqual(['1.0.0', '1.0.0']);
    await installVersion(released('1.1.0'));
    expect(names(), 'current names the second release once it is installed').toEqual(['1.1.0', '1.1.0']);
  }, 5 * MINUTE);
});
