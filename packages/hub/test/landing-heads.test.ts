import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkFile, draftFor, requirement, SHOP, World, type Ev, type Ran, type Round } from '../../../tests/acceptance/1331/helpers.ts';

const MIN = 60_000;
const SAMS = 'sam/shop';
const says = (word: string) => `export const v = '${word}';\n`;
const draft = (issue: number, n: number) => draftFor(issue, [requirement('R1', `x${n} works`, checkFile(`own${n}`))]);
const none: Round = { landed: [], held: [], sent_back: [], stopped: null, joined: [] };
const heldFor = (round: Round, pr: number): string => round.held.find((h) => h.pr === pr)?.reason ?? 'not held';

describe("another account's change", () => {
  let w: World;
  let fork: string;
  const rounds: Record<string, { ran: Ran; round: Round }> = {};
  const prs: Record<string, number> = {};
  const asked: Record<string, Ev[]> = {};
  const answers: Record<string, number | string | null> = {};
  let said: string[] = [];
  const questions = async (pr: number): Promise<Ev[]> => (await w.asks()).filter((e) => e.data.kind === 'unblock' && String(e.data.question).startsWith(`PR #${pr} `));

  async function round(name: string): Promise<void> {
    const judged = await w.deep(['land', 'judge', '--repo', w.checkout, '--json'], { timeoutMs: 12 * MIN });
    const ran = judged.code === 0 ? await w.deep(['land', '--repo', w.checkout, '--json'], { timeoutMs: 12 * MIN }) : judged;
    const landed = ran.code === 0 ? ran.json as unknown as Round : none;
    const seen = [...landed.landed, ...landed.held].map((x) => x.pr);
    const before = judged.code === 0 ? judged.json as unknown as Round : none;
    rounds[name] = { ran, round: { ...landed, held: [...landed.held, ...before.held.filter((h) => !seen.includes(h.pr))] } };
  }
  async function fromFork(branch: string, word: string | undefined, file = 'src/x3.ts'): Promise<number> {
    const issue = w.issue(`Issue for sam's ${branch}`);
    if (word) {
      await w.git(w.work, 'fetch', '-q', 'origin');
      await w.git(w.work, 'checkout', '-q', '--detach', 'origin/main');
      writeFileSync(join(w.work, file), says(word));
      await w.git(w.work, 'commit', '-q', '-a', '-m', `Change ${branch}`);
      execFileSync('git', ['-C', w.work, 'push', '-q', fork, `HEAD:refs/heads/${branch}`], { env: { ...process.env, FORGE_ACTOR: 'sam' }, stdio: 'ignore' });
    }
    const pr = w.forge.gate.inner.pull({ repo: SHOP, head: branch, head_repo: SAMS, title: branch });
    const at = Date.now();
    w.forge.pulls.set(pr, { body: `Closes #${issue}`, login: 'sam', created: at, updated: at, merged: false, mergedSha: null, closed: false });
    return pr;
  }
  async function pushedBySam(x2: string): Promise<void> {
    const mine = w.token;
    Object.assign(w, { token: w.forge.gate.person('sam', true) });
    await w.branch('theirs', { 'src/x2.ts': says(x2) });
    Object.assign(w, { token: mine });
  }
  async function yes(name: string): Promise<void> {
    const asked = (await questions(prs[name] ?? prs.theirs!)).at(-1);
    answers[name] = asked ? (await w.deep(['inbox', 'answer', `ask:${asked.id}`, 'done'])).code : 'no question';
  }

  beforeAll(async () => {
    w = await World.open({ drafts: [draft(100, 1), draft(101, 2), draft(102, 3), draft(103, 1), draft(104, 3), draft(105, 1), draft(106, 1)] });
    fork = w.forge.gate.inner.repo(SAMS, { parent: SHOP });

    prs.mine = (await w.change('mine', { 'src/x1.ts': says('one') })).pr;
    const theirs = w.issue("Issue for sam's branch");
    await pushedBySam('two');
    prs.theirs = w.pr('theirs', theirs);
    await round('first');
    await round('again');
    asked.first = await questions(prs.theirs);

    await pushedBySam('two, better');
    await round('pushed');
    asked.pushed = await questions(prs.theirs);
    await yes('pushed');
    await pushedBySam('two, better still');
    await round('pushed on');
    await yes('pushed on');
    await round('allowed');

    prs.namesake = await fromFork('mine', 'BROKEN');
    await round('namesake');
    asked.namesake = await questions(prs.namesake);

    prs.next = (await w.change('next', { 'src/x1.ts': says('one, again') })).pr;
    prs.elsewhere = await fromFork('elsewhere', 'three');
    prs.gone = await fromFork('gone', undefined);
    prs.clash = await fromFork('clash', 'one, as sam has it', 'src/x1.ts');
    await round('forks');
    asked.elsewhere = await questions(prs.elsewhere);
    asked.clash = await questions(prs.clash);
    await yes('elsewhere');
    await round('elsewhere');
    said = (await w.deep(['land', 'judge', '--repo', w.checkout], { timeoutMs: 12 * MIN })).stdout.trimEnd().split('\n');
  }, 45 * MIN);

  it('is told in lines, not in JSON, by deep land', () => {
    expect(said).toContainEqual(expect.stringMatching(new RegExp(`^PR #${prs.gone} for issue #\\d+ is held: it couldn't be judged: `)));
    expect(said).toContainEqual(expect.stringMatching(new RegExp(`^PR #${prs.clash} for issue #\\d+ is sent back: it conflicts with main in src/x1\\.ts$`)));
    expect(said.filter((line) => !/^PR #\d+ for issue #\d+ is /.test(line))).toEqual([]);
  });

  it('pushed to a branch of your repo, waits though its checks pass, while yours lands', () => {
    expect(rounds.first!.round.landed.map((l) => l.pr), JSON.stringify(rounds.first)).toEqual([prs.mine]);
    expect(heldFor(rounds.first!.round, prs.theirs!)).toMatch(/^BLOCKED\b.*untrusted head/s);
  });

  it('asks you once whether it may land, and a new push takes the place of the question it leaves behind', async () => {
    expect(asked.first).toHaveLength(1);
    expect(asked.pushed).toHaveLength(2);
    expect((await w.events()).filter((e) => e.kind === 'ask.superseded').map((e) => e.subject)).toContain(`ask:${asked.first![0]!.id}`);
  });

  it('lands on your yes, which covers the commit you were asked about and no later push', () => {
    expect(answers).toMatchObject({ pushed: 0, 'pushed on': 0 });
    expect(heldFor(rounds['pushed on']!.round, prs.theirs!)).toMatch(/^BLOCKED\b.*untrusted head/s);
    expect(rounds.allowed!.round.landed.map((l) => l.pr), JSON.stringify(rounds.allowed)).toEqual([prs.theirs]);
  });

  it("from a fork whose branch has the name of one of yours, is judged by its own commits, never by your branch's, and asks you nothing while it fails", () => {
    expect(heldFor(rounds.namesake!.round, prs.namesake!), JSON.stringify(rounds.namesake)).toMatch(/^FAIL\b.*own3/s);
    expect(asked.namesake).toEqual([]);
  });

  it('from a fork, stops nothing of yours: it waits for your yes, and one GitHub no longer has is held on its own', () => {
    expect(rounds.forks!.ran.code, rounds.forks!.ran.stderr.slice(0, 600)).toBe(0);
    expect(rounds.forks!.round.landed.map((l) => l.pr), JSON.stringify(rounds.forks)).toEqual([prs.next]);
    expect(heldFor(rounds.forks!.round, prs.elsewhere!)).toMatch(/^BLOCKED\b.*untrusted head/s);
    expect(asked.elsewhere).toHaveLength(1);
    expect(heldFor(rounds.forks!.round, prs.gone!)).toMatch(/couldn't be fetched/);
    expect(rounds.elsewhere!.round.landed.map((l) => l.pr), JSON.stringify(rounds.elsewhere)).toEqual([prs.elsewhere]);
  });

  it('leaves no row in deep status for the sessions its rounds judged as', async () => {
    expect((JSON.parse((await w.deep(['status', '--json'])).stdout) as { rows: { id: string }[] }).rows.filter((r) => r.id.startsWith('session:'))).toEqual([]);
  });

  it('takes its question back once it no longer merges with what landed meanwhile', async () => {
    expect(rounds.forks!.round.sent_back.map((b) => [b.pr, b.files]), JSON.stringify(rounds.forks)).toEqual([[prs.clash, ['src/x1.ts']]]);
    expect(asked.clash).toHaveLength(1);
    expect((await w.events()).filter((e) => e.kind === 'ask.moot').map((e) => e.subject)).toContain(`ask:${asked.clash![0]!.id}`);
  });
});
