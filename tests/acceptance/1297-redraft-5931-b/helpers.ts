import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const AC3 = 'AC3 #1297.a04bad6a';
export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const REPORT = 'docs/evidence/1297/moved-hashes.json';
export const TASTE_425 = 'tests/acceptance/425/TASTE.json';
export const BEFORE_THE_FIX = '5f5791e2d211cc2ac6cb9498917e387a3a7361b4';

export const TASTE_422_PICTURES = ['castle-t0.png', 'castle-t1.png', 'castle-t2.png', 'castle-t3.png', 'furnace-metal.png', 'sunlit-metal.png', 'castle-orbit.apng'] as const;
export const TASTE_424_PICTURES = ['engine-block.png', 'cutaway-shells.png', 'cutaway-section.png', 'additive-beams.png'] as const;
export const TASTE_425_PICTURES = ['mesh-levels.png', 'band-blend.png', 'ladder-climb.png', 'orbit-zoom.apng'] as const;

export type Hashes = Record<string, string>;
export interface Taste { verdict: string; when: string; screenshots: Hashes }
export interface Reported { recorded: string; drawn: string; moved: boolean }
export interface Report { fingerprint: Record<string, string>; hashes: Record<string, Reported> }

export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const readReport = (): Report => JSON.parse(readFileSync(join(REPO, REPORT), 'utf8')) as Report;

export function git(root: string, args: string[], env: Record<string, string> = {}): Buffer {
  const run = spawnSync('git', args, { cwd: root, maxBuffer: 1 << 28, env: { ...process.env, ...env } });
  expect(run.status, `git ${args.join(' ')}: ${String(run.stderr)}`).toBe(0);
  return run.stdout;
}

function tasteAt(root: string, rev: string): Taste | null {
  if (!String(git(root, ['ls-tree', '--name-only', rev, '--', TASTE_425])).trim()) return null;
  return JSON.parse(String(git(root, ['show', `${rev}:${TASTE_425}`]))) as Taste;
}

export function tasteOf425BeforeTheFix(): Taste {
  const taste = tasteAt(REPO, BEFORE_THE_FIX);
  expect(taste, `#425 held a taste record at ${BEFORE_THE_FIX}`).not.toBeNull();
  return taste!;
}

export function recordedBeforeTheFix(): Hashes {
  const held = (path: string): Buffer => git(REPO, ['show', `${BEFORE_THE_FIX}:${path}`]);
  const tasteOf = (issue: number): Hashes => (JSON.parse(String(held(`tests/acceptance/${issue}/TASTE.json`))) as Taste).screenshots;
  const recorded: Hashes = {};
  for (const k of [0, 1, 2, 3]) recorded[`422/golden/castle-t${k}`] = (JSON.parse(String(held(`tests/goldens/422/castle-t${k}.golden.json`))) as { digest: string }).digest;
  for (const name of TASTE_422_PICTURES) recorded[`422/taste/${name}`] = tasteOf(422)[name]!;
  for (const name of TASTE_424_PICTURES) recorded[`424/taste/${name}`] = sha256(held(`docs/evidence/424/${name}`));
  for (const name of TASTE_425_PICTURES) recorded[`425/taste/${name}`] = tasteOf(425)[name]!;
  return recorded;
}

export function misreported(report: Report, recorded: Hashes, drawn: Hashes): string[] {
  return Object.keys(recorded).flatMap((picture) => {
    const entry = report.hashes[picture];
    const moved = recorded[picture] !== drawn[picture];
    const truth = `${picture}: recorded ${recorded[picture]}, drawn ${drawn[picture]}, ${moved ? 'moved' : 'not moved'}`;
    if (!entry) return [`${truth}; the report leaves it out`];
    if (entry.recorded === recorded[picture] && entry.drawn === drawn[picture] && entry.moved === moved) return [];
    return [`${truth}; the report says recorded ${entry.recorded}, drawn ${entry.drawn}, ${entry.moved ? 'moved' : 'not moved'}`];
  });
}

export interface TasteChange { by: string; message: string; before: Taste | null; after: Taste | null }

export function tasteChangesSince(root: string, from: string): TasteChange[] {
  const commits = String(git(root, ['rev-list', '--reverse', '--topo-order', `${from}..HEAD`, '--', TASTE_425])).split('\n').filter(Boolean);
  const onDisk = join(root, TASTE_425);
  return [
    ...commits.map((sha) => ({ by: `commit ${sha.slice(0, 10)}`, message: String(git(root, ['log', '-1', '--format=%B', sha])), before: tasteAt(root, `${sha}^`), after: tasteAt(root, sha) })),
    { by: 'the working tree', message: '', before: tasteAt(root, 'HEAD'), after: existsSync(onDisk) ? (JSON.parse(readFileSync(onDisk, 'utf8')) as Taste) : null },
  ];
}

const callOf = (taste: Taste | null): string => JSON.stringify(taste && [taste.verdict, taste.when, Object.entries(taste.screenshots).sort()]);
const isFor1297 = (message: string): boolean => /^#1297\b|\(#1297\)\s*$|\b(?:closes|fixes|resolves|part of) #1297\b/im.test(message);

export function wrongTasteChanges(changes: TasteChange[]): string[] {
  return changes.flatMap(({ by, message, before, after }) => {
    if (callOf(before) === callOf(after)) return [];
    if (!after) return [`${by} deletes ${TASTE_425}`];
    if (isFor1297(message)) return [`${by}, a change for #1297, re-records ${TASTE_425}`];
    if (before && !(Date.parse(after.when) > Date.parse(before.when))) return [`${by} re-records ${TASTE_425} under a call made at ${after.when}, no later than the one it replaces (${before.when})`];
    return [];
  });
}
