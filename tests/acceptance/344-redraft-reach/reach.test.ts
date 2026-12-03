import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { cleanup, hookIn, makeRepo, makeWorld, REPO, ulid, withHub, withRecord, type World } from '../355/helpers.ts';

const TAG = '#344.ba9f0acc';
const CLI = join(REPO, 'packages/cli/dist/main.js');
const HOUR = 3_600_000;
const MINUTE = 60_000;
const PROJECT = 'shop';
const RULE_FILE = '.github/instructions/render.instructions.md';
const RULE_TEXT = '---\napplyTo: "packages/dev/**"\n---\n- Every exported render function takes its canvas as the first argument.\n';
const OLD_SCOPE = 'packages/dev/**';
const NEW_SCOPE = 'packages/dev/render/**';
const SESSIONS = 40;
const RENDER = new Set([4, 17, 31]);
const DEV_ONLY = new Set([1, 7, 10, 13, 20, 24, 27, 34, 38]);
const ELSEWHERE = ['web/app.ts', 'packages/app/main.ts', 'packages/devtools/cli.ts', 'packages/render/dev.ts', 'docs/dev/notes.md', 'packages/dev-kit/index.ts'];

const idOf = (n: number): string => `month${String(n).padStart(2, '0')}`;
const handleOf = (n: number): string => `session:${idOf(n)}`;

function pathsOf(n: number): string[] {
  const other = ELSEWHERE[n % ELSEWHERE.length]!;
  if (RENDER.has(n)) return [other, `packages/dev/render/canvas${n}.ts`, 'packages/dev/render/canvas.ts'];
  if (DEV_ONLY.has(n)) return [other, `packages/dev/src/part${n}.ts`, n % 2 ? 'packages/dev/README.md' : 'packages/dev/src/index.ts'];
  return [other, ELSEWHERE[(n + 1) % ELSEWHERE.length]!];
}

async function seedMonth(w: World, repo: string, now: number): Promise<void> {
  await withRecord(w, async ({ record }) => {
    for (let n = SESSIONS - 1; n >= 0; n--) {
      const session = idOf(n);
      const conn = hookIn(session, PROJECT);
      const start = now - (n * 17 + 2) * HOUR;
      await record.append(conn, { v: 1, id: ulid(start), kind: 'session.start', ts: start, data: { agent: 'claude-code', worktree: repo, branch: 'main', thread: session } });
      const calls = pathsOf(n);
      for (let k = 0; k < calls.length; k++) {
        const at = start + (k + 1) * MINUTE;
        await record.append(conn, { v: 1, id: ulid(at), kind: 'tool.before', ts: at, data: { kind: k === 0 ? 'read' : 'edit', paths: [join(repo, calls[k]!)], command: null } });
      }
      const shell = start + 10 * MINUTE;
      await record.append(conn, { v: 1, id: ulid(shell), kind: 'tool.before', ts: shell, data: { kind: 'shell', paths: [], command: 'git status' } });
    }
  });
}

function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('TMUX') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' };
}

interface Reach { sessions: { handle: string; tool_calls: number }[]; tool_calls: number }
function preview(w: World, repo: string, scope: string): Reach {
  const ran = spawnSync(process.execPath, [CLI, 'rules', 'reach', '--repo', repo, '--scope', scope, '--json'], { cwd: repo, env: childEnv(w.home), encoding: 'utf8', timeout: 60_000 }); // deadline: one record read through the hub; a hang becomes a failure
  if (ran.status !== 0) throw Error(`BLOCKED: deep rules reach --scope ${scope} exited ${String(ran.status)}: ${ran.stderr.slice(0, 2000)}`);
  const reach = JSON.parse(ran.stdout) as Reach;
  if (!Array.isArray(reach.sessions)) throw Error(`BLOCKED: deep rules reach --scope ${scope} printed no sessions: ${ran.stdout.slice(0, 2000)}`);
  return reach;
}
const handles = (r: Reach): string[] => r.sessions.map((s) => s.handle).sort();
const expected = (keep: (n: number) => boolean): string[] => Array.from({ length: SESSIONS }, (_, n) => n).filter(keep).map(handleOf).sort();

afterAll(cleanup);

it(`${TAG} rescoping a rule from packages/dev/** to packages/dev/render/** shows before save that 12 of the month's 40 sessions matched the old scope and 3 match the new one, each by handle`, async () => {
  const w = makeWorld();
  const repo = makeRepo(join(w.tmp, 'shop'), [{
    [RULE_FILE]: RULE_TEXT,
    'packages/dev/render/canvas.ts': 'export const canvas = 1;\n',
    'packages/dev/src/index.ts': 'export const dev = 1;\n',
    'web/app.ts': 'export const app = 1;\n',
  }]).dir;
  await seedMonth(w, repo, Date.now());

  const [old, rescoped] = await withHub(w, {}, async () => [preview(w, repo, OLD_SCOPE), preview(w, repo, NEW_SCOPE)]);

  const oldHandles = handles(old);
  const newHandles = handles(rescoped);
  expect(oldHandles.length, `the preview of ${OLD_SCOPE} counts ${oldHandles.length} of the month's ${SESSIONS} sessions: ${oldHandles.join(', ')}`).toBe(12);
  expect(newHandles.length, `the preview of ${NEW_SCOPE} counts ${newHandles.length} of the month's ${SESSIONS} sessions: ${newHandles.join(', ')}`).toBe(3);
  expect(oldHandles, `the sessions the preview of ${OLD_SCOPE} names`).toEqual(expected((n) => RENDER.has(n) || DEV_ONLY.has(n)));
  expect(newHandles, `the sessions the preview of ${NEW_SCOPE} names`).toEqual(expected((n) => RENDER.has(n)));
  expect(readFileSync(join(repo, RULE_FILE), 'utf8'), `${RULE_FILE} after both previews, before any save`).toBe(RULE_TEXT);
}, 300_000); // deadline: a hub start plus two CLI reads; a hang becomes a failure
