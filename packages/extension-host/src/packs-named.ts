import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { texts } from './host-shared.js';

export function packsNamed(project: string): string[] {
  const file = join(project, '.deepbuild', 'packs.json');
  if (!existsSync(file)) return [];
  const { packs } = JSON.parse(readFileSync(file, 'utf8')) as { packs?: unknown };
  if (!texts(packs)) throw Error(`${file} names no list of packs`);
  for (const pack of packs as string[]) if (isAbsolute(pack) || pack.split('/').includes('..')) throw Error(`${file} names ${pack}, which isn't a folder inside the project`);
  return packs as string[];
}
