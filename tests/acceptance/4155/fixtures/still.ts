import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../png.ts';

export const FILM = fileURLToPath(new URL('../../../fixtures/films/release-still/film.json', import.meta.url));
export const STILL = '30';

export interface StillRecord { platform: string; film: string; still: string; width: number; height: number; pixels: string }

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
export const exportArgs = (film: string, out: string): string[] => ['export', '--document', film, '--still', STILL, '--out', out];

export function stillRecord(png: Buffer, platform: string): StillRecord {
  const image = decodePng(png);
  return { platform, film: sha256(readFileSync(FILM)), still: STILL, width: image.width, height: image.height, pixels: sha256(image.rgba) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const deep = process.argv[2];
  if (!deep || !existsSync(deep)) {
    console.error('usage: node tests/acceptance/4155/fixtures/still.ts <the app folder\'s deep launcher, such as DeepBuild.app/Contents/Resources/runtime/bin/deep>');
    process.exit(2);
  }
  const home = mkdtempSync(join(tmpdir(), 'dh4155-'));
  try {
    copyFileSync(FILM, join(home, 'film.json'));
    const out = join(home, 'still.png');
    const r = spawnSync(deep, exportArgs(join(home, 'film.json'), out), { cwd: home, env: { HOME: home, TMPDIR: home, PATH: '/usr/bin:/bin' }, encoding: 'utf8', timeout: 10 * 60_000 });
    if (r.status !== 0 || !existsSync(out)) {
      console.error(`deep export exited ${r.status}: ${r.stdout}${r.stderr}`);
      process.exit(1);
    }
    console.log(JSON.stringify(stillRecord(readFileSync(out), process.platform)));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
