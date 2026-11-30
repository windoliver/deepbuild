import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../854/redraft-3300/helpers.ts';

export const REFERENCE_MACS_FILE = join('crates', 'deep-show', 'reference-macs.json');

export function referenceMacsOfTheCheckout(): string[] {
  const listed = JSON.parse(readFileSync(join(REPO, REFERENCE_MACS_FILE), 'utf8')) as unknown;
  if (!Array.isArray(listed) || listed.length === 0 || !listed.every((m) => typeof m === 'string' && m !== '')) {
    throw new Error(`${REFERENCE_MACS_FILE} lists no reference Mac models: ${JSON.stringify(listed)}`);
  }
  return listed as string[];
}

export function referenceMacProblem(): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  let model: string;
  try {
    model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e) {
    return `cannot read hw.model: ${(e as Error).message}`;
  }
  const macs = referenceMacsOfTheCheckout();
  return macs.includes(model) ? null : `hw.model ${model || 'unknown'} is not among ${REFERENCE_MACS_FILE}'s ${macs.join(', ')}`;
}
