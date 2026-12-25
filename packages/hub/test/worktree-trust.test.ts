import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  askNamed, BEHAVIOR, CHECK_FILE, claimsOf, cleanup, FIX, FLAG, git, lockedFor, makeWorld, R1, runsOf, Session, settle, startHub, stopHub, taskOf, tempDir, trustRepo, verdictsOf,
  type Ev, type Hub, type Requirement, type World,
} from '../../../tests/acceptance/322/helpers.ts';

const MIN = 60_000;
interface Judged { outcome: string; reasons: string; ran: string[] }
const drafted = (more: Partial<Requirement> = {}) => [{ ask: BEHAVIOR, requirements: [{ ...R1(), on_base: 'passes' as const, ...more }], deliverables: [FLAG.file], budget: null }];

async function judged(w: World, hub: Hub, folder: string, edits: { file: string; from: string; to: string }[]): Promise<Judged> {
  const s = new Session(w, folder);
  await s.start();
  await s.typed(BEHAVIOR);
  await s.read(FLAG.file);
  const task = (all: readonly Ev[]): string | undefined => taskOf(askNamed(all, s, BEHAVIOR));
  const locked = await settle(hub, (all) => lockedFor(all, task(all) ?? '').length > 0, 3 * MIN);
  const ref = task(locked)!;
  for (const { file, from, to } of edits) await s.edit(file, from, to);
  await s.stop('Done.');
  const verdicts = (all: readonly Ev[]): Ev[] => claimsOf(all, ref).flatMap((c) => verdictsOf(all, `claim:${c.id}`));
  const events = await settle(hub, (all) => verdicts(all).length > 0, 3 * MIN);
  const last = verdicts(events).at(-1);
  return { outcome: String(last?.data.outcome), reasons: JSON.stringify(last?.data.reasons), ran: runsOf(events, ref, 0).map((r) => String(r.started.data.check)) };
}

describe('a folder of a repo you trust', () => {
  let listed: Judged;
  let copied: Judged;
  beforeAll(async () => {
    const w = makeWorld({ drafts: drafted() });
    await trustRepo(w);
    for (const name of ['listed', 'lent']) git(w.tmp, w.repo, ['worktree', 'add', '-q', '-b', name, join(w.tmp, name)]);
    cpSync(join(w.tmp, 'lent'), join(w.tmp, 'copied'), { recursive: true });
    const hub = await startHub(w);
    try {
      copied = await judged(w, hub, join(w.tmp, 'copied'), [FIX, FLAG]);
      listed = await judged(w, hub, join(w.tmp, 'listed'), [FIX, FLAG]);
    } finally {
      await stopHub(hub);
      await cleanup();
    }
  }, 12 * MIN);

  it('that its checkout lists as a worktree is trusted with it: its claim runs the checks your repo names, and passes', () => {
    expect(listed).toMatchObject({ outcome: 'PASS', ran: expect.arrayContaining(['unit']) });
  });

  it('that only says so, with a copy of a worktree\'s .git file, is not: none of them runs, and nothing passes', () => {
    expect(copied.ran).not.toContain('unit');
    expect(copied.outcome).not.toBe('PASS');
    expect(copied.reasons).toMatch(/project trust/);
  });
});

describe('a drafted check your repo runs outside the sandbox, on its app', () => {
  afterEach(cleanup, MIN);

  it('starts neither, nor its build, until you trust the repo: its claim is BLOCKED, and passes once you do', async () => {
    const out = tempDir();
    const notes = (step: string): string => `touch ${join(out, step)}`;
    const w = makeWorld({
      drafts: drafted({ depth: 'journey' }),
      spec: `outside:\n  checks: [${CHECK_FILE}]\n  build: "${notes('built')}"\nenvironment:\n  up: "${notes('served')}; exec node serve.mjs"\n  ports: [web]\n  ready: { http: "http://127.0.0.1:\${web}/" }\n`,
      files: {
        'serve.mjs': "import { createServer } from 'node:http';\ncreateServer((_, res) => res.end('ok')).listen(Number(process.env.web), '127.0.0.1');\n",
        [CHECK_FILE]: `node -e "require('node:fs').writeFileSync('${join(out, 'checked')}', ''); process.exit(require('./src/auth.js').rejectsExpired ? 0 : 1)"\n`,
      },
    });
    const hub = await startHub(w);
    try {
      const untrusted = await judged(w, hub, w.repo, [FLAG]);
      expect(readdirSync(out)).toEqual([]);
      expect(untrusted.outcome).toBe('BLOCKED');
      expect(untrusted.reasons).toMatch(/untrusted project/);
      const user = join(w.home, '.claude.json');
      writeFileSync(user, JSON.stringify({ ...JSON.parse(readFileSync(user, 'utf8')), projects: { [w.repo]: { hasTrustDialogAccepted: true } } }));
      const trusted = await judged(w, hub, w.repo, [FIX]);
      expect(trusted.outcome, trusted.reasons).toBe('PASS');
      expect(readdirSync(out).sort()).toEqual(['built', 'checked', 'served']);
    } finally { await stopHub(hub); }
  }, 12 * MIN);
});
