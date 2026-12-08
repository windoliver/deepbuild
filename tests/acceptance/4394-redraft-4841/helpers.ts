import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { FONTS, freshDir, mappedRegions, occurrences, probeOf, residentBytes, wasRead, type Pack, type Side } from '../4394/helpers.ts';

export const faceFilesIn = (folder: string): string[] => readdirSync(folder).filter((f) => /\.(ttf|otf)$/.test(f)).sort();

export const sideFontFolder = (side: Side): string => join(side.src, 'crates', 'deep-text', 'fonts');

export const sideFaceFiles = (side: Side): string[] => faceFilesIn(sideFontFolder(side));

export function packBeside(exe: string, prefix: string, from: string = FONTS): Pack {
  const dir = freshDir(prefix);
  const linked = join(dir, basename(exe));
  linkSync(exe, linked);
  const fonts = join(dir, 'fonts');
  mkdirSync(fonts);
  for (const file of faceFilesIn(from)) copyFileSync(join(from, file), join(fonts, file));
  return { dir, exe: linked, fonts };
}

const SYSTEM_PREFIXES = ['/System/', '/usr/lib/', '/usr/share/', '/Library/Apple/', '/private/var/db/', '/private/var/folders/', '/dev/'];

export function faceMappingProblems(pid: number, files: readonly string[], pack: string): string[] {
  const regions = mappedRegions(pid);
  const faces = new Set([...faceFilesIn(FONTS), ...faceFilesIn(pack)]);
  const problems: string[] = [];
  for (const file of files) {
    for (const r of regions.filter((x) => basename(x.path) === file)) {
      if (residentBytes(r.resident) !== 0) problems.push(`${file} has ${r.resident} resident (${r.kind}) from ${r.path}`);
    }
  }
  const ours = [...new Set(regions.map((r) => r.path).filter((p) => p.startsWith('/') && !SYSTEM_PREFIXES.some((s) => p.startsWith(s)) && !faces.has(basename(p)) && existsSync(p)))];
  for (const path of ours) {
    let bytes: Buffer;
    try { bytes = readFileSync(path); } catch { continue; }
    for (const file of files) if (occurrences(bytes, probeOf(readFileSync(join(FONTS, file)))) > 0) problems.push(`${file}'s bytes are compiled into ${basename(path)}, which the process maps`);
  }
  for (const file of files) if (wasRead(join(pack, file))) problems.push(`${file} in the pack was read`);
  return problems;
}

export function facesEitherSide(head: Side, base: Side): Map<string, Buffer> {
  const fonts = new Map<string, Buffer>();
  for (const file of sideFaceFiles(base)) fonts.set(file, readFileSync(join(sideFontFolder(base), file)));
  for (const file of sideFaceFiles(head)) {
    const bytes = readFileSync(join(sideFontFolder(head), file));
    const known = fonts.get(file);
    if (!known) fonts.set(file, bytes);
    else if (!known.equals(bytes)) fonts.set(`${file} (head)`, bytes);
  }
  return fonts;
}

export function facesShippedNow(head: Side, base: Side): Map<string, Buffer> {
  const atBase = new Set(sideFaceFiles(base));
  return new Map(sideFaceFiles(head).map((file): [string, Buffer] => [file, readFileSync(join(sideFontFolder(atBase.has(file) ? base : head), file))]));
}

export const facesOf = (side: Side): Map<string, Buffer> =>
  new Map(sideFaceFiles(side).map((file): [string, Buffer] => [file, readFileSync(join(sideFontFolder(side), file))]));
