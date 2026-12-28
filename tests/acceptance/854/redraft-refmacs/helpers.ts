import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../redraft-3370/helpers.ts';

export * from '../redraft-3370/helpers.ts';

const sh = (cmd: string, ...args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

const referenceMacs = (): string[] => JSON.parse(readFileSync(join(REPO, 'crates', 'deep-show', 'reference-macs.json'), 'utf8')) as string[];

export function referenceMacProblem(): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  let model: string, chip: string, gib: number;
  try {
    model = sh('sysctl', '-n', 'hw.model');
    chip = sh('sysctl', '-n', 'machdep.cpu.brand_string');
    gib = Math.round(Number(sh('sysctl', '-n', 'hw.memsize')) / 2 ** 30);
  } catch (e) {
    return `cannot read the machine: ${(e as Error).message}`;
  }
  if (!referenceMacs().includes(model)) return `not a reference Mac: ${model} / ${chip} / ${gib} GiB`;
  return null;
}
