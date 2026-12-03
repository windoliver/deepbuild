import { afterAll, describe, expect, it } from 'vitest';
import {
  CRITERION, REMOVED_EVENT, cleanup, deep, deepBuildEntries, doctor, failedItems, fixCommands, itemShown, makeMachine, readSettings,
  removeDeepBuildEntryByHand, runCheckoutSession, setUp, shown, type DoctorItem, type DoctorRun, type Machine, type Ran,
} from './helpers.ts';

afterAll(cleanup);

interface AfterSession { m: Machine; doctor: DoctorRun }
interface AfterRemoval extends AfterSession { removed: number; afterRemoval: DoctorRun; naming: DoctorItem[] }
interface AfterFix extends AfterRemoval { fixRuns: { args: string[]; ran: Ran }[]; afterFix: DoctorRun }

let sessionStage: Promise<AfterSession> | undefined;
let removalStage: Promise<AfterRemoval> | undefined;
let fixStage: Promise<AfterFix> | undefined;

const afterSetupAndSession = (): Promise<AfterSession> => (sessionStage ??= (async () => {
  const m = makeMachine();
  await setUp(m);
  const { session, failing, passing, commit } = await runCheckoutSession(m);
  if (failing.code === 0 || passing.code !== 0 || commit.code !== 0) {
    throw Error(`${CRITERION} BLOCKED: the scripted session must run the failing checkout test, fix it, pass and commit: first run ${shown(failing)}; second run ${shown(passing)}; commit ${shown(commit)}`);
  }
  const broken = session.runs.filter((r) => !r.own && (r.ran.code !== 0 || r.ran.timedOut));
  if (broken.length) {
    throw Error(`${CRITERION} BLOCKED: DeepBuild's hook entries must run cleanly through the session before the doctor is read after it: ${broken.map((r) => `${r.event}: ${r.command}: ${shown(r.ran)}`).join(' | ')}`);
  }
  return { m, doctor: await doctor(m) };
})());

const mentionsRemovedEvent = (i: DoctorItem): boolean => i.level !== 'ok' && i.code !== 'not_checked' && `${i.evidence} ${i.fix}`.includes(REMOVED_EVENT);

const afterRemovalByHand = (): Promise<AfterRemoval> => (removalStage ??= (async () => {
  const before = await afterSetupAndSession();
  const removed = removeDeepBuildEntryByHand(before.m, REMOVED_EVENT);
  if (!removed.length) throw Error(`${CRITERION} BLOCKED: deep setup wrote no ${REMOVED_EVENT} hook entry of DeepBuild's into ${before.m.home}/.claude/settings.json to remove: ${JSON.stringify(readSettings(before.m).hooks)}`);
  const afterRemoval = await doctor(before.m);
  const back = deepBuildEntries(readSettings(before.m)).filter((e) => e.event === REMOVED_EVENT);
  if (back.length) throw Error(`${CRITERION} INCONCLUSIVE: DeepBuild's ${REMOVED_EVENT} entry, removed by hand, was back in the settings by the time deep doctor had read them, so the doctor wasn't read with it missing: ${JSON.stringify(back.map((e) => e.hook))}`);
  return { ...before, removed: removed.length, afterRemoval, naming: afterRemoval.items.filter(mentionsRemovedEvent) };
})());

const afterRunningTheFix = (): Promise<AfterFix> => (fixStage ??= (async () => {
  const before = await afterRemovalByHand();
  const commands = before.naming.flatMap((i) => fixCommands(i.fix));
  if (!commands.length) throw Error(`${CRITERION} deep doctor named no deep command as the fix for DeepBuild's missing ${REMOVED_EVENT} entry: ${JSON.stringify(before.naming.map(itemShown))}; doctor ${shown(before.afterRemoval.plain)}`);
  const fixRuns: { args: string[]; ran: Ran }[] = [];
  for (const args of commands) fixRuns.push({ args, ran: await deep(before.m, args, 1_800_000) });
  return { ...before, fixRuns, afterFix: await doctor(before.m) };
})());

const failedShown = (d: DoctorRun): string => JSON.stringify(failedItems(d).map(itemShown));

describe(`${CRITERION} #668's AC4 as #3596 words its redraft: after setup and the session no item of deep doctor is failed and it exits 0 or 3, and DeepBuild's hook entry removed by hand is named with its exact fix and deep doctor exits non-zero`, () => {
  it(`${CRITERION} after deep setup and a scripted Claude Code session in checkout-web, deep doctor lists its items with none failed and exits 0 or 3`, async () => {
    const { doctor: d } = await afterSetupAndSession();
    expect(d.items.length, `${CRITERION} deep doctor --json must list its items: ${shown(d.json)}`).toBeGreaterThan(0);
    expect(failedShown(d), `${CRITERION} after setup and the session no item of deep doctor may be failed: ${shown(d.plain)}`).toBe('[]');
    expect([0, 3], `${CRITERION} after setup and the session deep doctor must exit 0 or 3: ${shown(d.plain)}`).toContain(d.plain.code);
    expect([0, 3], `${CRITERION} after setup and the session deep doctor --json must exit 0 or 3: ${shown(d.json)}`).toContain(d.json.code);
  }, 3_600_000);

  it(`${CRITERION} with DeepBuild's ${REMOVED_EVENT} hook entry removed by hand from the Claude Code user settings, deep doctor names that entry missing with a deep command as its fix and exits non-zero`, async () => {
    const { afterRemoval: d, naming } = await afterRemovalByHand();
    expect(naming.map(itemShown), `${CRITERION} with DeepBuild's ${REMOVED_EVENT} entry removed by hand, an item of deep doctor --json must name the missing ${REMOVED_EVENT} entry: ${JSON.stringify(d.items.filter((i) => i.level !== 'ok').map(itemShown))}`).not.toEqual([]);
    for (const i of naming) {
      expect(fixCommands(i.fix), `${CRITERION} the item naming the missing ${REMOVED_EVENT} entry must give a deep command as its fix: ${itemShown(i)}`).not.toEqual([]);
      expect(d.plain.stdout, `${CRITERION} deep doctor, as a person reads it, must show the missing entry and its fix: ${itemShown(i)}`).toContain(i.evidence);
      expect(d.plain.stdout, `${CRITERION} deep doctor, as a person reads it, must show the fix for the missing entry: ${itemShown(i)}`).toContain(i.fix);
    }
    expect(d.plain.code, `${CRITERION} with DeepBuild's ${REMOVED_EVENT} entry removed by hand, deep doctor must exit non-zero: ${shown(d.plain)}`).not.toBe(0);
    expect(d.plain.code, `${CRITERION} deep doctor must end with an exit code: ${shown(d.plain)}`).not.toBeNull();
  }, 3_600_000);

  it(`${CRITERION} the fix deep doctor names for DeepBuild's removed ${REMOVED_EVENT} entry is exact: once it is run, the entry is back in the user settings and deep doctor again fails no item and exits 0 or 3`, async () => {
    const { m, fixRuns, afterFix: d } = await afterRunningTheFix();
    const ran = fixRuns.map((f) => `deep ${f.args.join(' ')}: ${shown(f.ran)}`).join(' | ');
    expect(deepBuildEntries(readSettings(m)).filter((e) => e.event === REMOVED_EVENT).length, `${CRITERION} running the named fix must put DeepBuild's ${REMOVED_EVENT} entry back in the user settings; ran ${ran}`).toBeGreaterThan(0);
    expect(failedShown(d), `${CRITERION} once the named fix ran, no item of deep doctor may be failed; ran ${ran}; doctor ${shown(d.plain)}`).toBe('[]');
    expect([0, 3], `${CRITERION} once the named fix ran, deep doctor must exit 0 or 3; ran ${ran}; doctor ${shown(d.plain)}`).toContain(d.plain.code);
  }, 3_600_000);
});
