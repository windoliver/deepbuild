import { beforeAll, describe, expect, it } from 'vitest';
import { checkFile, draftFor, requirement, SHOP, World } from '../1331/helpers.ts';
import { CRITERION, LiveSession, shownReply, type CallFromSession } from './helpers.ts';

const MIN = 60_000;

interface Scene { w: World; replies: Map<string, CallFromSession>; landingsBefore: number; landingsAfterSession: number }
let scene: Scene | undefined;

const callsOf = (w: World, issue: number): [string, Record<string, unknown>][] => [
  ['land.judge', { repo: w.checkout }],
  ['land.round', { repo: w.checkout }],
  ['work.once', { repo: w.checkout, issues: [issue] }],
  ['workspace.revert', { id: 'w-3915b' }],
  ['record.backup', { folder: `${w.tmp}/backup-3915b` }],
  ['acceptance.start', { issue: `https://github.com/${SHOP}/issues/${issue}`, repo: w.checkout, base: w.base, design: ['docs/technical-design.md'], command: 'true', agent: 'claude' }],
];

beforeAll(async () => {
  const w = await World.open({ drafts: [draftFor(100, [requirement('R1', 'x1 works', checkFile('own1'))])] });
  const change = await w.change('only', { 'src/x1.ts': "export const v = 'only';\n" });
  const judged = await w.judge();
  if (judged.code !== 0) throw Error(`BLOCKED: deep land judge from your own terminal exited ${judged.code}: ${judged.stderr.slice(0, 600)}`);
  const landingsBefore = (await w.landings()).length;
  const session = await LiveSession.startIn(w, w.work);
  const replies = new Map<string, CallFromSession>();
  for (const [method, params] of callsOf(w, change.issue)) replies.set(method, await session.callAsCli(method, params));
  const landingsAfterSession = (await w.landings()).length;
  scene = { w, replies, landingsBefore, landingsAfterSession };
}, 20 * MIN);

describe(`${CRITERION} the six CLI-only calls from inside a live session's process tree`, () => {
  it(`${CRITERION} refuses land.round, land.judge, work.once, workspace.revert, record.backup and acceptance.start with role when a session's child calls them with the control token and no peer in its hello`, () => {
    const s = scene!;
    const codes = Object.fromEntries([...s.replies].map(([method, call]) => [method, call.reply?.error?.code ?? (call.reply && 'result' in call.reply ? 'served' : `no reply (${call.end})`)]));
    expect(codes, [...s.replies].map(([method, call]) => shownReply(method, call)).join('\n')).toEqual({ 'land.judge': 'role', 'land.round': 'role', 'work.once': 'role', 'workspace.revert': 'role', 'record.backup': 'role', 'acceptance.start': 'role' });
  });

  it(`${CRITERION} lands no merge from the session's land.round and work.once, while the same landing from your own terminal reaches main`, async () => {
    const s = scene!;
    expect(s.landingsBefore, 'nothing has landed before the session calls').toBe(0);
    expect(s.landingsAfterSession, `main's first-parent line after the session's calls: ${JSON.stringify((await s.w.landings()))}; forge merges ${JSON.stringify(s.w.forge.merges)}`).toBe(0);
    expect(s.w.forge.merges.length, 'the forge recorded a merge from the session\'s calls').toBe(0);
    const yours = await s.w.land();
    expect(yours.code, `deep land from your own terminal exited ${yours.code}: ${yours.stderr.slice(0, 600)}`).toBe(0);
    expect((await s.w.landings()).length, 'the change the session could not land lands from your own terminal, so its PASS was landable').toBe(1);
  }, 15 * MIN);
});
