import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, inconclusive, sha256 } from '../425/helpers.ts';

const RECORDS_WHEN_THE_FIX_WAS_WRITTEN = '5f5791e2d2';
const REPORT = 'docs/evidence/1297/moved-hashes.json';
const TASTE_OF_425 = 'tests/acceptance/425/TASTE.json';

export interface Report {
  fingerprint: Record<string, string>;
  hashes: Record<string, { recorded: string; drawn: string; moved: boolean }>;
}
export interface TasteCall { verdict: string; when: string; screenshots: Record<string, string> }
export interface Brought { message: string; call: TasteCall }

function git(...args: string[]): Buffer {
  const ran = spawnSync('git', args, { cwd: REPO, maxBuffer: 256 * 1024 * 1024 });
  if (ran.error || ran.status !== 0) inconclusive(`git ${args.join(' ')} can't read this checkout's history: ${ran.error?.message ?? ran.stderr.toString()}`);
  return ran.stdout;
}
const fileAt = (commit: string, path: string): Buffer => git('show', `${commit}:${path}`);
const jsonAt = <T>(commit: string, path: string): T => JSON.parse(fileAt(commit, path).toString()) as T;
const jsonHeld = <T>(path: string): T => JSON.parse(readFileSync(join(REPO, path), 'utf8')) as T;

export const movedHashesReport = (): Report => jsonHeld<Report>(REPORT);

export function recordedHashes(): Record<string, string> {
  const at = RECORDS_WHEN_THE_FIX_WAS_WRITTEN;
  const recorded: Record<string, string> = {};
  for (const castle of ['castle-t0', 'castle-t1', 'castle-t2', 'castle-t3']) recorded[`422/golden/${castle}`] = jsonAt<{ digest: string }>(at, `tests/goldens/422/${castle}.golden.json`).digest;
  for (const issue of [422, 425]) {
    for (const [name, hash] of Object.entries(jsonAt<TasteCall>(at, `tests/acceptance/${issue}/TASTE.json`).screenshots)) recorded[`${issue}/taste/${name}`] = hash;
  }
  for (const name of ['additive-beams.png', 'cutaway-section.png', 'cutaway-shells.png', 'engine-block.png']) recorded[`424/taste/${name}`] = sha256(fileAt(at, `docs/evidence/424/${name}`));
  return recorded;
}

export const tasteCallHeldFor425 = (): TasteCall => jsonHeld<TasteCall>(TASTE_OF_425);

export const tasteCallsBroughtFor425 = (): Brought[] => git('log', '--topo-order', '--format=%H', '--', TASTE_OF_425).toString().trim().split('\n')
  .map((commit) => ({ message: git('log', '-1', '--format=%B', commit).toString(), call: jsonAt<TasteCall>(commit, TASTE_OF_425) }));

function issueNamedFirst(message: string): string | undefined {
  const named = /(?:#|acceptance\/)(\d+)|\((\d+)\)/.exec(message);
  return named?.[1] ?? named?.[2];
}
const asMade = ({ verdict, screenshots }: TasteCall): string => JSON.stringify([verdict, Object.entries(screenshots).sort()]);

export function whyNotItsOwnersCall(held: TasteCall, newestFirst: Brought[]): string | null {
  const made = newestFirst.findLast(({ call }) => call.when === held.when);
  if (!made) return `INCONCLUSIVE: no commit brings ${TASTE_OF_425}'s call of ${held.when}, so nothing says whose it is`;
  if (issueNamedFirst(made.message) === '1297') return `#1297's own change re-recorded ${TASTE_OF_425}: "${made.message.split('\n')[0]}"`;
  if (asMade(made.call) !== asMade(held)) return `${TASTE_OF_425} was re-recorded under the call of ${held.when}, which was made on other pictures or with another verdict`;
  return null;
}
