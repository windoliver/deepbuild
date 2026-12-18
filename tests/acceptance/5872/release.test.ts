import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { AC, HOST_BINARY, MACHINE, OTHER_BINARY, REPO, buildRelease, cleanup, machineOf, sha256 } from './helpers.ts';

afterAll(cleanup, 60_000);

describe(AC.release, () => {
  test('a release\'s relay folder holds deep-relay for Linux on x86_64 and arm64, each hash in its listing and in the manifest\'s', async () => {
    const release = buildRelease();
    const { contentsOf } = await import(join(REPO, 'scripts/release-artifacts.mjs')) as { contentsOf(dir: string): { path: string; sha256: string }[] };
    const failures: string[] = [];
    const manifest = new Map((existsSync(release.dir) ? contentsOf(dirname(release.dir)) : []).map((f) => [f.path, f.sha256]));
    for (const file of [OTHER_BINARY, HOST_BINARY]) {
      const path = join(release.dir, file);
      if (!existsSync(path)) { failures.push(`the release holds no relay/${file}: ${release.said}`); continue; }
      const hash = sha256(readFileSync(path));
      if (machineOf(path) !== MACHINE[file]) failures.push(`relay/${file} is no Linux program for its processor (ELF machine ${machineOf(path)}, not ${MACHINE[file]})`);
      if (!readFileSync(path).includes('usage: deep-relay --listen')) failures.push(`relay/${file} is not deep-relay`);
      if (release.files[file] !== hash) failures.push(`listing.json gives relay/${file} ${release.files[file] ?? 'no hash'}, and its bytes hash to ${hash}`);
      if (manifest.get(`relay/${file}`) !== hash) failures.push(`the release's manifest lists ${manifest.get(`relay/${file}`) ?? 'no entry'} for relay/${file}, not ${hash}`);
    }
    expect(failures).toEqual([]);
  }, 1_800_000);
});
