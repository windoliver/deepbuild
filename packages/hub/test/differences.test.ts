import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { runCommandCheck } from '@deepbuild/checks-command';
import { sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { openCheckouts } from '@deepbuild/gate';
import type { LeaseTable } from '@deepbuild/leases';
import { openRecord, ulid } from '@deepbuild/record';
import type { JobRecord, JobSpec } from '@deepbuild/runner';
import { openSupervisor } from '@deepbuild/supervisor';
import { Differences, type DifferencesOptions } from '../src/differences.js';
import { writeApproved } from '../src/hub-shared.js';
import { referenceOf, type Reference } from '../src/reference.js';

const slug = (fold: string): string => `import { readFileSync } from 'node:fs';\nconsole.log(readFileSync(0, 'utf8')${fold}.toLowerCase().replace(/[^a-z0-9]+/g, '-'));\n`;
const FOLDS_ACCENTS = ".normalize('NFD').replace(/\\p{M}/gu, '')";

it("a second implementation answers from its own commit, and you're asked about a difference once, whichever run finds it", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'differences-')));
  const repo = join(dir, 'repo');
  const git = (...args: string[]): string => execFileSync('git', ['-C', repo, '-c', 'user.name=Ann', '-c', 'user.email=ann@example.com', ...args], { encoding: 'utf8' }).trim();
  const commit = (path: string, text: string): string => { writeFileSync(join(repo, path), text); git('add', '-A'); git('commit', '-q', '-m', path); return git('rev-parse', 'HEAD'); };
  mkdirSync(join(repo, 'bin'), { recursive: true });
  git('init', '-q', '-b', 'main');
  const old = commit('bin/slug.mjs', slug(FOLDS_ACCENTS));
  git('tag', 'legacy');
  let head = commit('bin/slug.mjs', slug(''));
  const record = await openRecord({ path: join(dir, 'record.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const host = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } });
  const checkouts = await openCheckouts({ store: join(dir, 'objects'), root: join(dir, 'checkouts'), kinds: [], host, leases: {} as LeaseTable, now: Date.now });
  try {
    const held = new Map<string, Uint8Array>();
    const ended = new Map<string, { outcome: string; stdout: string }>();
    const keep = async (bytes: Uint8Array): Promise<string> => { held.set(sha256Hex(bytes), bytes); return sha256Hex(bytes); };
    const reference = await referenceOf({ clause: { command: 'node bin/slug.mjs', to: 'legacy', scope: '' }, folder: repo, head, git: async (...args) => git(...args), keep }) as Reference;
    expect(reference).toMatchObject({ kind: 'implementation', handle: old });
    const run: DifferencesOptions['run'] = async (r) => {
      if (r.approved) writeApproved(r.cwd, r.check, held.get(r.approved)!, 0o644);
      const handle = `run:${ulid(Date.now())}`;
      const ran = await runCommandCheck({ host, run: handle, spec: { kind: 'command', runner: r.command, inputs: [r.check], depth: 'unit', oracle: 'code', contract: null }, checkout: r.cwd, deadline: 120_000, env: r.env });
      ended.set(handle, { outcome: ran.outcome, stdout: ran.output.stdout });
      return handle;
    };
    const appendCore: DifferencesOptions['appendCore'] = async (kind, data, extra = {}) => void await record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 1, id: ulid(Date.now()), kind, ts: Date.now(), data: data as JsonValue, ...extra });
    const differences = new Differences({
      request: async () => { throw Error('no answer here files a task'); }, api: '', token: async () => undefined, login: async () => undefined, raw: (query, values) => record.raw(query, values), appendCore,
      asks: () => asks, spaces: () => ({}) as ReturnType<DifferencesOptions['spaces']>, head: async () => head, closed: () => false, now: Date.now, plant: undefined, folder: dir,
      runner: () => ({
        submit: async (spec: JobSpec) => ({ job: `job of ${spec.inputs!.map((i) => i.ref).join(' and ')}`, state: 'running' }) as JobRecord,
        wait: async (job: string) => ({ job, state: 'finished', result: '{"requests":[{"request":"Crème Brûlée","why":"accents"},{"request":"Hello World","why":"none"}]}' }) as JobRecord,
      }),
      checkouts: () => checkouts, keep, fetch: async (sha256) => held.get(sha256)!, run, ended: async (handle) => ended.get(handle)!.outcome, output: async (handle) => ended.get(handle)!.stdout,
    });
    const [one, two, three] = ['1', '2', '3'].map((n) => `ask:01KRUN0000000000000000RVN${n}`) as [string, string, string];
    const looked = async (ask: string, landed: string[]): Promise<Record<string, unknown>> => {
      const at = head;
      return vi.waitFor(async () => {
        differences.turn({ ask, paused: false, repo, slug: 'ann/shop', space: undefined, agents: ['claude-code'], reference, landed, session: undefined });
        const page = await differences.page({ ask, repo }, reference) as { differences: Record<string, unknown> | null };
        expect(page.differences).toMatchObject({ commit: at, refused: null });
        return page.differences!;
      }, { timeout: 120_000, interval: 50 });
    };

    const first = await looked(one, ['#1 PR #2']);
    expect(first).toMatchObject({
      job: `job of ${head} and ${old}`, requests: 2, left_out: [], kept: [],
      proposed: [{ request: 'Crème Brûlée', answer: 'creme-brulee', row: 1 }], dropped: [{ request: 'Hello World', why: 'its check passes on both' }],
    });
    const [row] = first.proposed as { ask: string; check: string; sha256: string }[];
    expect(await looked(two, ['#5 PR #6'])).toMatchObject({ proposed: [], dropped: expect.arrayContaining([expect.objectContaining({ request: 'Crème Brûlée', why: `another run already holds it: ${row!.ask}` })]) });
    await asks.answer({ writer: 'cli', actor: 'you', scope: 'you' }, row!.ask, { option: 'deny', rows: [1] });
    head = commit('README.md', 'Pages are named by slug.\n');
    expect(await looked(one, ['#1 PR #2', '#3 PR #4'])).toMatchObject({ proposed: [], left_out: [{ request: 'Crème Brûlée', ask: row!.ask }] });
    await appendCore('goal.locked', { ask: two, by: row!.ask, version: 2, checks: [{ check: row!.check, sha256: row!.sha256, request: 'Crème Brûlée', task: 'ann/shop#9' }] }, { subject: two });
    expect(await looked(three, ['#7 PR #8'])).toMatchObject({ proposed: [], dropped: expect.arrayContaining([expect.objectContaining({ request: 'Crème Brûlée', why: 'another run already holds it: ann/shop#9' })]) });
    expect(await record.raw(`SELECT count(*) AS asked FROM events WHERE kind = 'ask.created'`)).toEqual([{ asked: 1 }]);
  } finally {
    await checkouts.close();
    await host.close();
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 300_000);
