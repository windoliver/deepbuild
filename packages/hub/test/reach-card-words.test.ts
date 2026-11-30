import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { advanceTo, answer, choice, cleanup, created, deepAs, FIRST, PersonSession, reaching, record, shown, world, type Line, type World } from '../../../tests/acceptance/1340/helpers.ts';
import { hookRequest } from '../../../tests/acceptance/16/helpers.ts';

afterEach(cleanup, 120_000);

const MINUTE = 60_000;
const DRAFT = [{ id: 'keep', label: 'Keep a draft state' }, { id: 'none', label: 'No draft state' }];
const CURRENCY = [{ id: 'usd', label: 'US dollars' }, { id: 'eur', label: 'Euros' }];
const KEY = 'sk-ssh-ed25519@openssh.com AAAAGnNrLXNzaC1lZDI1NTE5QG9wZW5zc2guY29t';

const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim();
const inboxSays = async (w: World): Promise<string> => {
  const r = await deepAs(w, ['inbox']);
  expect(r.code, shown(r)).toBe(0);
  return r.stdout;
};
function cardOf(said: string, handle: string): string {
  const lines = said.split('\n');
  const at = lines.findIndex((line) => line.endsWith(`  ${handle}`));
  if (at < 0) return '';
  const end = lines.findIndex((line, i) => i > at && !line.startsWith('    '));
  return lines.slice(at, end < 0 ? undefined : end).join('\n');
}
function shippedRules(w: World): void {
  const rules = JSON.parse(readFileSync(join(import.meta.dirname, '../../../crates/deep-hook/default-rules.json'), 'utf8')) as { proofs?: unknown };
  delete rules.proofs;
  mkdirSync(w.hub.root, { recursive: true });
  writeFileSync(join(w.hub.root, 'rules.json'), JSON.stringify(rules));
}
async function matchedHook(w: World, s: PersonSession, extra: Line, matched: string[]): Promise<string> {
  const agent = (s as unknown as { agent: { send(command: Line): Promise<Line> } }).agent;
  const r = await agent.send({ op: 'hook', address: w.hub.socket, request: { ...hookRequest(s.session, 'PreToolUse', extra), matched }, token: s.person.token, cwd: s.person.clone });
  return JSON.stringify(r.lines);
}

it('deep inbox says who an ask goes to next, then who had it first, and a held signing call asks a listed approver with the change shown', async () => {
  const w = await world();
  shippedRules(w);
  const bob = await PersonSession.open(w, w.bob);
  await bob.change(FIRST.maya);
  const { handle } = await bob.raise(choice('Should an order keep a draft state before it is placed?', 'req:orderdraft', DRAFT));
  expect(await reaching(w, w.maya, handle)).toContain(handle);
  const before = cardOf(await inboxSays(w), handle);
  expect(before).toMatch(/\n {4}also goes to bob .* if no one answers(\n|$)/);
  expect(before).not.toContain('had it first');

  writeFileSync(join(w.bob.clone, '.deepbuild', 'approvers'), `maya namespaces="git" ${KEY}\n`);
  git(w.bob.clone, 'add', '-A');
  git(w.bob.clone, 'commit', '-q', '-m', 'approvers');
  git(w.bob.clone, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  writeFileSync(join(w.bob.clone, 'api', 'orders.ts'), 'export const orders = ["draft"];\n');
  git(w.bob.clone, 'commit', '-q', '-am', 'drafts');
  const commit = git(w.bob.clone, 'rev-parse', 'HEAD');
  const held = await matchedHook(w, bob, { tool_name: 'Bash', tool_input: { command: `git tag -s deep/approved/drafts -m 'Approves: api/orders.ts' ${commit}` }, tool_use_id: `toolu_${randomBytes(10).toString('hex')}` }, ['no-approval-tag-sign']);
  expect(held).toContain('DeepBuild blocked this');
  let approval: string | undefined;
  for (let i = 0; i < 80 && !approval; i++) {
    approval = (await record(w)).filter((e) => e.kind === 'ask.created' && String(e.data?.question).startsWith(`Approve commit ${commit.slice(0, 12)}`)).map((e) => `ask:${e.id}`)[0];
    if (!approval) await new Promise((r) => setTimeout(r, 250)); // deadline: paces 80 reads of the record; an ask never raised fails at the expect below
  }
  expect(approval, 'the held signing call raised an approval ask').toBeDefined();
  expect(String((await created(w, approval!)).data.question)).toContain('+export const orders = ["draft"];');
  expect(await reaching(w, w.maya, approval!)).toContain(approval);
  expect((await record(w)).filter((e) => e.kind === 'ask.routed' && e.subject === approval).map((e) => e.data)).toEqual([{ to: 'maya', first: null, next: 'bob', because: 'approvers' }]);

  const ask = await created(w, handle);
  await advanceTo(w, ask.ts + (Number(ask.data.deadline) - ask.ts) / 2 + MINUTE);
  expect(await reaching(w, w.bob, handle)).toContain(handle);
  const after = cardOf(await inboxSays(w), handle);
  expect(after).toMatch(/\n {4}maya had it first(\n|$)/);
  expect(after).not.toContain('also goes to bob');
}, 600_000);

it('deep inbox closes a second person\'s ask the first person\'s answer decided, naming who answered', async () => {
  const w = await world();
  const maya = await PersonSession.open(w, w.maya);
  const bob = await PersonSession.open(w, w.bob);
  await maya.change(FIRST.maya);
  await bob.change(FIRST.bob);
  const mayas = await maya.raise(choice('Which currency should prices show by default?', 'req:currency', CURRENCY));
  const bobs = await bob.raise(choice('What currency do prices default to?', 'req:currency', CURRENCY));
  expect(await reaching(w, w.maya, mayas.handle)).toContain(mayas.handle);
  expect(await reaching(w, w.bob, bobs.handle)).toContain(bobs.handle);
  await answer(w, w.maya, mayas.handle, 'usd');
  let said = '';
  for (let i = 0; i < 40 && !said.includes(`decided for you  ${bobs.handle}`); i++) {
    said = await inboxSays(w);
    await new Promise((r) => setTimeout(r, 250)); // deadline: paces 40 reads of the inbox; a card never closed fails at the expect below
  }
  expect(said).toMatch(new RegExp(`decided for you  ${bobs.handle}  .*, answered by maya\\n`));
}, 600_000);
