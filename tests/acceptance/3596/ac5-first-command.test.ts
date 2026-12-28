import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { answers, cargoBuild, changes, checkout, cleanup, deep, hasDeepEntry, hubUp, makeHome, shown, snapshot, socketOf, stopHubByPid, waitFor, type Home, type Ran } from '../668/helpers.ts';
import { AC5, FINISHED, HOOKS_RECORD, PLANT_FIRST_COMMAND, STOPPED, blockedUnlessPlanted, holds, serviceCalls, setupRecords, useLauncher } from './helpers.ts';

afterAll(cleanup, 120_000);

const setupsFiles = (rel: string): boolean => !(rel.startsWith('.deepbuild/') && rel.split('/').length > 2) && !rel.startsWith('.cache') && !/\.(sock|pid|lock|log)$/.test(rel);

interface FirstCommand { when: string; status: Ran; records: string[]; hooksRecord: boolean; entry: boolean; launched: string[]; answering: boolean }
async function firstStatus(h: Home, cwd: string, when: string): Promise<FirstCommand> {
  const calls = serviceCalls(h).length;
  const status = await deep(h, ['status'], { cwd });
  const answering = (await waitFor(() => answers(socketOf(h)), 30_000)) === true;
  return { when, status, records: setupRecords(h), hooksRecord: holds(h, HOOKS_RECORD), entry: hasDeepEntry(h, 'PreToolUse'), launched: serviceCalls(h).slice(calls), answering };
}
function setsUpProblems(h: Home, f: FirstCommand): string[] {
  const out: string[] = [];
  const said = `the first deep status ${f.when}`;
  if (!f.records.includes(FINISHED)) {
    const stopped = f.records.includes(STOPPED) ? `; ${STOPPED} says ${readFileSync(join(h.root, STOPPED), 'utf8').trim()}` : '';
    out.push(`${AC5} ${said} must set up, and ~/.deepbuild holds no ${FINISHED}${stopped}: ${shown(f.status)}`);
  }
  if (!f.hooksRecord) out.push(`${AC5} ${said} must set up, and ~/.deepbuild holds no ${HOOKS_RECORD}: ${shown(f.status)}`);
  if (!f.entry) out.push(`${AC5} ${said} must set up, and ~/.claude/settings.json holds no PreToolUse entry of DeepBuild's: ${shown(f.status)}`);
  if (!f.launched.some((call) => call.startsWith('launcher '))) out.push(`${AC5} ${said} must set up, and it never handed the hub's login service to the service manager: ${JSON.stringify(f.launched)}`);
  if (!f.answering) out.push(`${AC5} ${said} must set up, and no hub answers at ${socketOf(h)}`);
  return out;
}

interface NoSetup { status: Ran; records: string[]; calls: string[]; changed: string[] }
async function statusOverHooksRecord(h: Home, cwd: string, plant?: string): Promise<NoSetup> {
  await stopHubByPid(h);
  for (const name of [FINISHED, STOPPED]) rmSync(join(h.root, name), { force: true });
  if (!holds(h, HOOKS_RECORD)) throw Error(`${AC5} BLOCKED: deep setup must leave ~/.deepbuild/${HOOKS_RECORD} for the first command to find`);
  const calls = serviceCalls(h).length;
  const before = snapshot(h.home, setupsFiles);
  const status = await deep(h, ['status'], { cwd, env: { DEEP_HUB_PLANT: plant } });
  return { status, records: setupRecords(h), calls: serviceCalls(h).slice(calls), changed: changes(before, snapshot(h.home, setupsFiles)) };
}
function runsNoSetupProblems(n: NoSetup): string[] {
  const out: string[] = [];
  const said = `with neither setup record and ${HOOKS_RECORD} there, the first deep status must run no setup`;
  if (n.records.length) out.push(`${AC5} ${said}: it wrote ${n.records.join(' and ')} over ${HOOKS_RECORD}: ${shown(n.status)}`);
  if (n.calls.length) out.push(`${AC5} ${said}: it called the login service over ${HOOKS_RECORD}: ${JSON.stringify(n.calls)}`);
  if (n.changed.length) out.push(`${AC5} ${said}: it changed files of setup's over ${HOOKS_RECORD}: ${n.changed.join('; ')}`);
  return out;
}

interface World { fresh: Home; first: FirstCommand; undo: Ran; afterUndo: string[]; again: FirstCommand; kept: NoSetup; planted: NoSetup }
let made: Promise<World> | undefined;
const world = (): Promise<World> => (made ??= make());

async function make(): Promise<World> {
  await cargoBuild();
  const fresh = makeHome({ fast: true });
  useLauncher(fresh);
  const freshRepo = checkout(fresh);
  mkdirSync(fresh.root, { mode: 0o700 });
  const first = await firstStatus(fresh, freshRepo.dir, `in a ~/.deepbuild with neither setup record and no ${HOOKS_RECORD}`);
  const undo = await deep(fresh, ['setup', '--undo'], { cwd: freshRepo.dir });
  const afterUndo = [...setupRecords(fresh), ...(holds(fresh, HOOKS_RECORD) ? [HOOKS_RECORD] : [])];
  const again = await firstStatus(fresh, freshRepo.dir, 'after deep setup --undo');

  const set = makeHome({ fast: true });
  useLauncher(set);
  const setRepo = checkout(set);
  const setup = await deep(set, ['setup'], { cwd: setRepo.dir });
  if (setup.code !== 0) throw Error(`${AC5} BLOCKED: deep setup must exit 0 before its ${FINISHED} is taken away by hand: ${shown(setup)}`);
  await hubUp(set);
  const kept = await statusOverHooksRecord(set, setRepo.dir);
  const planted = await statusOverHooksRecord(set, setRepo.dir, PLANT_FIRST_COMMAND);
  return { fresh, first, undo, afterUndo, again, kept, planted };
}

describe(`AC5 ${AC5} In a \`~/.deepbuild\` with neither setup record and no \`claude-hooks.json\`, the first \`deep status\` sets up. With \`claude-hooks.json\` there it runs no setup: it writes no setup record, calls no login service and changes no file of setup's. After \`deep setup --undo\`, the first \`deep status\` sets up again. A planted first command that sets up over \`claude-hooks.json\` fails this test`, () => {
  it(`AC5 ${AC5} the first deep status sets up in a ~/.deepbuild made by hand, and again after deep setup --undo; with setup's claude-hooks.json there and its setup-finished.json taken away by hand, it writes no setup record, calls no login service and changes no file of setup's`, async () => {
    const w = await world();
    const problems = [...setsUpProblems(w.fresh, w.first), ...runsNoSetupProblems(w.kept)];
    if (w.undo.code !== 0) problems.push(`${AC5} deep setup --undo, the OS confirming you, must exit 0 before the first command after it is read: ${shown(w.undo)}`);
    if (w.afterUndo.length) problems.push(`${AC5} deep setup --undo must leave neither setup record and no ${HOOKS_RECORD}, and left ${w.afterUndo.join(', ')}: ${shown(w.undo)}`);
    problems.push(...setsUpProblems(w.fresh, w.again));
    expect(problems, `${AC5} the first deep command in a ~/.deepbuild with neither setup record`).toEqual([]);
  }, 1_800_000);

  it(`AC5 ${AC5} (planted first command ${PLANT_FIRST_COMMAND}) a first command that sets up over claude-hooks.json fails the same check, naming claude-hooks.json`, async () => {
    const w = await world();
    blockedUnlessPlanted(AC5, PLANT_FIRST_COMMAND, w.planted.status);
    expect(runsNoSetupProblems(w.planted).some((p) => p.startsWith(AC5) && p.includes(`over ${HOOKS_RECORD}`)), `${AC5} the check must fail on DEEP_HUB_PLANT=${PLANT_FIRST_COMMAND}, naming ${HOOKS_RECORD}: ${shown(w.planted.status)}; records ${JSON.stringify(w.planted.records)}, login service calls ${JSON.stringify(w.planted.calls)}, changed ${JSON.stringify(w.planted.changed)}`).toBe(true);
  }, 1_800_000);
});
