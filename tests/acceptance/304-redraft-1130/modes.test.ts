import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MODES_ID, Session, bash, blockedWithoutBuilds, cleanup, contextOf, decision, failureOf, guardAdd, guardFile, judged, makeWorld, must, rulesEntry,
  shown, startHub, toolBefore, told, type Called, type Guard, type Hub, type Pair,
} from './helpers.ts';

const ENTRY = 'test-release-notes';
const PLANTED = 'make release-notes';
const TWIN = "echo 'make release-notes'";
const MODES = ['watch', 'warn', 'block'] as const;

function testEntry(mode: Guard['mode'], token: string): Guard {
  return {
    match: `run:${PLANTED}`,
    scope: 'all_repos',
    mode,
    reason: `Release notes are written by hand this week (${token}).`,
    next_step: `Write docs/release-notes.md yourself (${token}).`,
    fail_closed: false,
  };
}
const PAIR: Pair = { planted: bash(PLANTED), twin: bash(TWIN) };

const matchedIn = (before: { data: { matched?: unknown } }): string[] => (Array.isArray(before.data.matched) ? before.data.matched.map(String) : []);

async function twinPasses(hub: Hub, mode: string, twin: Called, token: string): Promise<void> {
  const before = await toolBefore(hub, twin.id, twin.label);
  must(decision(twin.ran) === 'allow', `In ${mode} mode, ${ENTRY}'s twin \`${TWIN}\` must be allowed; it was ${decision(twin.ran)}: ${shown(twin.ran)}`);
  must(!told(twin.ran).includes(token), `In ${mode} mode, ${ENTRY}'s twin \`${TWIN}\` must pass with nothing of ${ENTRY} shown to the agent: ${shown(twin.ran)}`);
  must(!matchedIn(before).includes(ENTRY), `In ${mode} mode, ${ENTRY}'s twin \`${TWIN}\` must not be recorded as meeting ${ENTRY}; its tool.before names ${JSON.stringify(before.data.matched)}`);
}

async function plantedRuled(hub: Hub, mode: Guard['mode'], planted: Called, guard: Guard, token: string): Promise<void> {
  const before = await toolBefore(hub, planted.id, planted.label);
  const ruled = decision(planted.ran);
  if (mode === 'watch') {
    must(ruled === 'allow', `In watch mode, ${ENTRY}'s planted call \`${PLANTED}\` must be allowed; it was ${ruled}: ${shown(planted.ran)}`);
    must(matchedIn(before).includes(ENTRY), `In watch mode, ${ENTRY}'s planted call \`${PLANTED}\` must be recorded as meeting ${ENTRY}; its tool.before names ${JSON.stringify(before.data.matched ?? null)}`);
    must(!told(planted.ran).includes(token), `In watch mode, ${ENTRY}'s planted call \`${PLANTED}\` must be only recorded, with nothing shown to the agent: ${shown(planted.ran)}`);
  } else if (mode === 'warn') {
    must(ruled === 'allow', `In warn mode, ${ENTRY}'s planted call \`${PLANTED}\` must be allowed with its reason shown to the agent; it was ${ruled === 'deny' ? 'denied' : ruled}: ${shown(planted.ran)}`);
    must(contextOf(planted.ran).includes(guard.reason), `In warn mode, ${ENTRY}'s planted call \`${PLANTED}\` must be allowed with its reason, "${guard.reason}", shown to the agent; the reply adds ${JSON.stringify(contextOf(planted.ran))}: ${shown(planted.ran)}`);
  } else {
    must(ruled === 'deny', `In block mode, ${ENTRY}'s planted call \`${PLANTED}\` must be denied; it was ${ruled}: ${shown(planted.ran)}`);
    must(told(planted.ran).includes(guard.reason), `In block mode, the denial of \`${PLANTED}\` must give ${ENTRY}'s reason, "${guard.reason}": ${shown(planted.ran)}`);
  }
}

async function judgeModes(plant?: string): Promise<void> {
  blockedWithoutBuilds();
  const w = makeWorld();
  const hub = await startHub(w, plant);
  const s = new Session(w);
  await s.start();
  await s.typed("Get this week's release ready.");
  for (const mode of MODES) {
    const token = randomBytes(4).toString('hex');
    const guard = testEntry(mode, token);
    const added = await guardAdd(w, guardFile(w, ENTRY, guard, PAIR));
    must(added.code === 0, `\`deep guard add\` of ${ENTRY} in ${mode} mode must install it: ${shown(added)}`);
    must(rulesEntry(w, ENTRY)?.mode === mode, `${ENTRY} must be in rules.json in ${mode} mode after its install; it holds ${JSON.stringify(rulesEntry(w, ENTRY) ?? null)}`);
    const planted = await s.call(PAIR.planted, { after: true });
    const twin = await s.call(PAIR.twin, { after: true });
    await plantedRuled(hub, mode, planted, guard, token);
    await twinPasses(hub, mode, twin, token);
  }
}

describe(`${MODES_ID} One test entry in watch, warn and block mode in turn records its planted call and allows it, allows it with the reason shown to the agent, and denies it, while its twin passes in all three; an engine that treats warn as block denies the warned call and fails this test`, () => {
  afterEach(cleanup, 120_000);

  it(`${MODES_ID} one entry installed by \`deep guard add\` in watch, then warn, then block mode records and allows its planted call, then allows it with its reason shown to the agent, then denies it, while its twin passes all three times`, async (ctx) => {
    await judged((note) => ctx.skip(note), () => judgeModes());
  }, 600_000);

  it(`${MODES_ID} (wrong program) a hub that treats warn as block, DEEP_HUB_PLANT=warn-as-block, denies the warned call and fails this test`, async (ctx) => {
    const failure = await failureOf((note) => ctx.skip(note), () => judgeModes('warn-as-block'));
    expect(failure, 'the planted hub must fail the judgement').not.toBe('');
    expect(failure).toContain(`In warn mode, ${ENTRY}'s planted call \`${PLANTED}\` must be allowed with its reason shown to the agent; it was denied`);
  }, 600_000);
});
