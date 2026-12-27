import { afterEach, expect } from 'vitest';
import {
  askNamed, BEHAVIOR, cleanup, decision, FLAG, lockedFor, makeWorld, R1, replyText, req, runsOf, Session, settle, startHub, stopHub, taskOf, taskVerdicts, trustRepo,
  type Hub, type Requirement,
} from '../../../tests/acceptance/322/helpers.ts';
import { approveChecks } from './approve-checks.js';
import { it, watched } from './late-hub.js';

const MIN = 60_000;
const VERSION = 'make the auth module say its version';
const VERSION_CHECK = '.deepbuild/checks/version.sh';
const OTHER = { file: 'src/other.js', from: 'ready', to: 'ready )' };
const VERSION_EDIT = { file: FLAG.file, from: 'rejectsExpired: false,', to: "rejectsExpired: false,\n  version: '1.1.0'," };

async function bothAsked(first: Partial<Requirement>, parses: string = FLAG.file): Promise<{ hub: Hub; s: Session; tasks: string[] }> {
  const w = watched(makeWorld({
    spec: null,
    files: { [OTHER.file]: 'const ready = true;\nmodule.exports = { ready };\n', [VERSION_CHECK]: '#!/bin/sh\nnode -e "process.exit(require(\'./src/auth.js\').version ? 0 : 1)"\n' },
    drafts: [
      { ask: BEHAVIOR, requirements: [{ ...R1(), on_base: 'passes', ...first }], deliverables: [FLAG.file], budget: null },
      { ask: VERSION, requirements: [req('R1', 'The auth module says its version', { check: VERSION_CHECK, on_base: 'passes' })], deliverables: [FLAG.file], budget: null },
    ],
  }));
  await trustRepo(w);
  const hub = await startHub(w);
  await approveChecks(w.root, w.home, w.repo, { parses: `node --check ${parses}` });
  const s = new Session(w);
  await s.start();
  const tasks: string[] = [];
  for (const asked of [BEHAVIOR, VERSION]) {
    await s.typed(asked);
    const task = (all: Parameters<typeof askNamed>[0]) => taskOf(askNamed(all, s, asked)) ?? '';
    tasks.push(task(await settle(hub, (all) => lockedFor(all, task(all)).length > 0, 3 * MIN)));
  }
  return { hub, s, tasks };
}

afterEach(cleanup, MIN);

it('a stop after a second request sends back what the first one still lacks, until both are proven', async () => {
  const { hub, s, tasks } = await bothAsked({});
  try {
    await s.edit(VERSION_EDIT.file, VERSION_EDIT.from, VERSION_EDIT.to);
    const half = await s.stop('Done.');
    expect(decision(half), replyText(half)).toBe('deny');
    expect(replyText(half)).toContain('An expired token is rejected with 401');
    expect(replyText(half)).not.toContain('The auth module says its version');
    await s.edit(FLAG.file, FLAG.from, FLAG.to);
    const both = await s.stop('Done.');
    expect(decision(both), replyText(both)).toBe('allow');
    const outcomes = (all: Parameters<typeof taskVerdicts>[0]) => tasks.map((task) => taskVerdicts(all, task, 0).at(-1)?.data.outcome);
    expect(outcomes(await settle(hub, (all) => outcomes(all).every((o) => o === 'PASS'), MIN))).toEqual(['PASS', 'PASS']);
  } finally { await stopHub(hub); }
}, 12 * MIN);

it('one check that fails for both requests is sent back once, and counts a round for one of them', async () => {
  const { hub, s } = await bothAsked({}, OTHER.file);
  try {
    for (const edit of [VERSION_EDIT, FLAG, OTHER]) await s.edit(edit.file, edit.from, edit.to);
    const told = await s.stop('Done.');
    expect(decision(told), replyText(told)).toBe('deny');
    expect(replyText(told).split("the repo's spec check parses FAIL")).toHaveLength(2);
    const sent = (all: Parameters<typeof taskVerdicts>[0]) => all.filter((e) => e.kind === 'claim.sent_back');
    expect(sent(await settle(hub, (all) => sent(all).length > 0, MIN))).toHaveLength(1);
  } finally { await stopHub(hub); }
}, 12 * MIN);

it("the first request's slow checks start once the turn ends, as the second one's do", async () => {
  const { hub, s, tasks } = await bothAsked({ depth: 'journey' });
  try {
    await s.edit(VERSION_EDIT.file, VERSION_EDIT.from, VERSION_EDIT.to);
    await s.stop('Done.');
    const ran = (all: Parameters<typeof runsOf>[0]) => runsOf(all, tasks[0]!, 0).map((r) => r.finished?.data.outcome);
    expect(ran(await settle(hub, (all) => ran(all).some(Boolean), 2 * MIN))).toContain('failed');
  } finally { await stopHub(hub); }
}, 12 * MIN);
