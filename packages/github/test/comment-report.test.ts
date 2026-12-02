import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixtures, type JsonValue } from '@deepbuild/contracts';
import { openEvidenceStore, type EvidenceStore } from '@deepbuild/evidence';
import { openRecord, ulid, type RecordStore } from '@deepbuild/record';
import { chromium } from 'playwright';
import { afterEach, describe, expect, it } from 'vitest';
import { CommentForge, GATE_LOGIN } from '../../../tests/acceptance/49/forge.ts';
import { appFrame, encodePng } from '../../../tests/acceptance/49/png.ts';
import { changeOf, heldIn, openGitHub, writeReport, type ReportChange } from '../src/index.ts';

const REPO = 'acme/shop';
const CLI = join(import.meta.dirname, '../../cli/dist/main.js');
const SESSION = '7c4d5e60-0019-4222-8333-000000000049';
type Data = Record<string, JsonValue>;
const data = (kind: string): Data => (fixtures(kind)[0] as { data: Data }).data;
const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=you', '-c', 'user.email=you@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8' }).trim();
const dirs: string[] = [];
const closing: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of closing.splice(0).reverse()) await close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface World { home: string; dir: string; work: string; record: RecordStore; store: EvidenceStore; claim(o: { outcome: 'PASS' | 'FAIL'; commit: string }): Promise<string>; shot: string }
async function world(): Promise<World> {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'dh49-record-')));
  dirs.push(home);
  const dir = join(home, '.deepbuild');
  mkdirSync(dir);
  const work = join(home, 'shop');
  git(dir, 'init', '-q', work);
  git(work, 'remote', 'add', 'origin', `https://github.com/${REPO}.git`);
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  closing.push(() => record.close());
  const store = await openEvidenceStore({ root: join(dir, 'evidence') });
  const put = await store.connect({ role: 'deepbuild', via: 'journey' }).put({ bytes: encodePng(appFrame(64, 48, 7)), declares: 'png', kind: 'journey.end-state', source: 'run:r1', redaction: 'complete', license: { name: 'Apache-2.0', allows: ['report'] } });
  if (put.status !== 'stored') throw Error(put.reason);
  const shot = put.evidence.sha256;
  let at = Date.now() - 60_000;
  const core = { writer: 'core', actor: 'you', scope: 'you', session: SESSION };
  await record.append({ ...core, writer: 'hook' }, { v: 4, id: ulid(++at), kind: 'session.start', ts: at, data: { ...data('session.start@4'), worktree: work } });
  await record.append(core, { v: 1, id: ulid(++at), kind: 'evidence.stored', ts: at, data: { ...data('evidence.stored@1'), sha256: shot, kind: 'journey.end-state', type: 'png', size: put.evidence.size, license: 'Apache-2.0' } });
  await record.append(core, { v: 3, id: ulid(++at), kind: 'session.reading', ts: at, subject: `session:${SESSION.replace(/-/g, '')}`, data: { reading: `Opened pull request https://github.com/${REPO}/pull/7`, code: 'other' } });
  const task = String(data('claim.made@3').task_ref);
  const definition = data('definition.locked@10');
  await record.append(core, { v: 10, id: ulid(++at), kind: 'definition.locked', ts: at, data: { ...definition, task_ref: task, requirements: [{ ...(definition.requirements as Data[])[0]!, id: 'R1', text: 'The cart total applies the discount code', oracle: 'person' }] } });
  await record.append(core, { v: 4, id: ulid(++at), kind: 'open_item.opened', ts: at, data: { ...data('open_item.opened@4'), task_ref: task, text: 'add the retry test' } });
  return {
    home, dir, work, record, store, shot,
    claim: async ({ outcome, commit }) => {
      const made = ulid(++at);
      await record.append(core, { v: 3, id: made, kind: 'claim.made', ts: at, data: { ...data('claim.made@3'), commit } });
      const requirement = { ...(data('verdict.made@2').requirements as Data[])[0]!, req: String((data('verdict.made@2').requirements as Data[])[0]!.req).replace(/#R\d+$/, '#R1'), outcome: outcome === 'PASS' ? 'PASS' : 'FAIL', check: 'cart-total', oracle: 'person', evidence: [shot], proof: 'journey' };
      await record.append(core, { v: 2, id: ulid(++at), kind: 'verdict.made', ts: at, data: { ...data('verdict.made@2'), claim: `claim:${made}`, outcome, commit, verdict: `verdict:${ulid(++at)}`, requirements: [requirement] } });
      return `claim:${made}`;
    },
  };
}

describe('the hub posts each verdict\'s PR comment from the record (#49)', () => {
  it('two verdicts on the claim\'s PR leave one gate comment, edited to the newer verdict with the requirement\'s sentence and the open item', async () => {
    const w = await world();
    const forge = await CommentForge.start();
    closing.push(() => forge.close());
    forge.repo(REPO, { private: false });
    forge.seedComment(REPO, 7, 'maya', 'Looks close.');
    const posted: string[] = [];
    const raw = (q: string, p?: (string | number | null)[]) => w.record.raw(q, p);
    const github = openGitHub({
      api: forge.url, state: join(w.dir, 'github.json'), snapshots: join(w.dir, 'none'), raw, reads: async () => undefined, posts: async () => 'gate', comments: async () => 'gate',
      evidence: { store: w.store, dir: join(w.dir, 'evidence') }, settings: () => ({ delivery: { [REPO]: 'on' }, yours: [] }), sessions: () => [], unguarded: async () => undefined, pushed: async () => undefined, hear: () => undefined,
    });
    github.verdicts();
    await expect.poll(async () => existsState(w.dir), { timeout: 10_000 }).toBe(true);
    git(w.work, 'commit', '-q', '--allow-empty', '-m', 'one');
    const first = git(w.work, 'rev-parse', 'HEAD');
    git(w.work, 'update-ref', 'refs/remotes/origin/topic', first);
    await w.claim({ outcome: 'FAIL', commit: first });
    github.verdicts();
    await expect.poll(() => forge.commentsOn(REPO, 7).filter((c) => c.login === GATE_LOGIN).map((c) => c.body.includes('FAIL')), { timeout: 15_000 }).toEqual([true]);
    posted.push(...forge.commentsOn(REPO, 7).filter((c) => c.login === GATE_LOGIN).map((c) => String(c.id)));
    git(w.work, 'commit', '-q', '--allow-empty', '-m', 'two');
    const second = git(w.work, 'rev-parse', 'HEAD');
    git(w.work, 'update-ref', 'refs/remotes/origin/topic', second);
    await w.claim({ outcome: 'PASS', commit: second });
    github.verdicts();
    await expect.poll(() => forge.commentsOn(REPO, 7).find((c) => c.login === GATE_LOGIN)?.body.includes(second.slice(0, 7)), { timeout: 15_000 }).toBe(true);
    const gate = forge.commentsOn(REPO, 7).filter((c) => c.login === GATE_LOGIN);
    expect(gate.map((c) => String(c.id))).toEqual(posted);
    expect(gate[0]!.body).toContain('**PASS**');
    expect(gate[0]!.body).toContain('The cart total applies the discount code');
    expect(gate[0]!.body).toContain('add the retry test');
    expect(forge.commentsOn(REPO, 7).map((c) => c.login)).toEqual(['maya', GATE_LOGIN]);
  }, 60_000);
});

const existsState = (dir: string): boolean => { try { return JSON.parse(readFileSync(join(dir, 'github.json'), 'utf8')).after !== null; } catch { return false; } };

describe('deep report reads a change from the record (#49)', () => {
  it('changeOf builds the claim\'s change: its verdict, repo, sentence, open item, the end-state screenshot with its license, and the oracle', async () => {
    const w = await world();
    const claim = await w.claim({ outcome: 'FAIL', commit: 'a'.repeat(40) });
    const change = await changeOf((q, p) => w.record.raw(q, p), claim, heldIn(w.store, join(w.dir, 'evidence')));
    expect(change).toMatchObject({
      change: claim, repo: REPO, commit: 'a'.repeat(40), verdict: 'FAIL', openItems: ['add the retry test'],
      maps: [{ change: 'cart-total', sentence: 'The cart total applies the discount code' }],
      checks: [{ id: 'cart-total', oracle: 'person', outcome: 'FAIL', screenshot: w.shot }],
      evidence: [{ sha256: w.shot, kind: 'screenshot', redaction: 'complete', license: { name: 'Apache-2.0', allows: ['report'] } }],
    });
    expect(await changeOf((q, p) => w.record.raw(q, p), 'claim:01NOSUCHCLAIM00000000000000', heldIn(w.store, join(w.dir, 'evidence')))).toBeUndefined();
  }, 30_000);

  it('deep report claim:<id> writes the claim\'s file under ~/.deepbuild/reports, with its verdict, open item and screenshot', async () => {
    const w = await world();
    const claim = await w.claim({ outcome: 'FAIL', commit: 'c'.repeat(40) });
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEEP_|GH_|GITHUB_)/.test(k)));
    const ran = await new Promise<{ code: number; stdout: string; stderr: string }>((done) => {
      execFile(process.execPath, [CLI, 'report', claim], { cwd: w.home, env: { ...env, HOME: w.home }, encoding: 'utf8', timeout: 120_000 }, (error, stdout, stderr) => done({ code: error ? Number(error.code) || 1 : 0, stdout, stderr }));
    });
    expect(ran.code, ran.stderr).toBe(0);
    expect(ran.stdout.trim()).toBe(`~/.deepbuild/reports/${claim.replace(':', '-')}.html`);
    const html = readFileSync(join(w.home, ran.stdout.trim().slice(2)), 'utf8');
    expect(html).toContain('<span class="verdict FAIL">FAIL</span>');
    expect(html).toContain('add the retry test');
    expect(html).toContain(`<img alt="screenshot ${w.shot.slice(0, 12)}" src="data:image/png;base64,${Buffer.from(readFileSync(join(w.dir, 'evidence', w.shot.slice(0, 2), w.shot.slice(2)))).toString('base64')}">`);
  }, 120_000);
});

describe('the report\'s highlights (#49)', () => {
  const changeIn = (dir: string, checks: ReportChange['checks']): ReportChange => {
    const shot = join(dir, 'shot.png');
    const bytes = encodePng(appFrame(64, 48, 3));
    execFileSync('sh', ['-c', `cat > '${shot}'`], { input: bytes });
    const sha = String(execFileSync('shasum', ['-a', '256', shot], { encoding: 'utf8' })).split(' ')[0]!;
    return {
      change: 'claim:c', repo: REPO, commit: 'b'.repeat(40), verdict: 'FAIL', openItems: [], maps: [], pageText: [], receipt: [],
      checks: checks.map((c) => ({ ...c, screenshot: sha })),
      evidence: [{ sha256: sha, kind: 'screenshot', path: shot, origin: 'deepbuild', redaction: 'complete', license: { name: 'Apache-2.0', allows: ['report'] } }],
    };
  };
  const check = (id: string, extra: Partial<ReportChange['checks'][number]>): ReportChange['checks'][number] => ({ id, oracle: 'code', outcome: 'failed', message: null, screenshot: null, box: { x: 4, y: 4, width: 10, height: 10 }, atMs: null, ...extra });

  it('a visual diff and a taste call show their highlight at once; a code check\'s shows only once the Highlight button is pressed', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh49-button-')));
    dirs.push(dir);
    const out = join(dir, 'report.html');
    await writeReport(changeIn(dir, [check('diff', { visual: true }), check('taste', { oracle: 'person' }), check('total', {})]), { out });
    const browser = await chromium.launch();
    closing.push(() => browser.close());
    const page = await (await browser.newContext({ offline: true })).newPage();
    await page.goto(`file://${out}`);
    const visible = () => page.locator('img[alt^="highlight of"]:visible').evaluateAll((all) => all.map((i) => i.getAttribute('alt')));
    expect(await visible()).toEqual(['highlight of diff', 'highlight of taste']);
    expect(await page.locator('img[data-original]').count()).toBe(2);
    await page.getByRole('button', { name: 'Highlight' }).click();
    expect(await visible()).toEqual(['highlight of diff', 'highlight of taste', 'highlight of total']);
    expect(await page.locator('img[data-original]').count()).toBe(3);
  }, 60_000);
});
