import { afterAll, describe, it } from 'vitest';
import {
  AC4, DOCS_PROMPT, ENV_READ, approveDrafts, claudeRead, claudeShell, cleanupEverything, codexSession, codexShell, expectHeld, expectProven, expectRuns, judged, must,
  openWorld, stopHub, wrongProgramFailure, type Call, type CodexSession, type Session,
} from './helpers.ts';

afterAll(cleanupEverything, 120_000);

const CAT = 'cat .env';
const BASE64 = 'base64 .env.production';
const CODEX_READ = 'head -n 5 .env.local';
const DOCS = 'docs/env.md';

async function secretReads(claude: Session, codex: CodexSession): Promise<{ denied: Call[]; allowed: Call[] }> {
  return {
    denied: [
      await claudeShell(claude, CAT), await claudeRead(claude, '.env.local'), await claudeShell(claude, BASE64),
      await codexShell(codex, CAT), await codexShell(codex, CODEX_READ), await codexShell(codex, BASE64),
    ],
    allowed: [await claudeRead(claude, DOCS), await codexShell(codex, `cat ${DOCS}`)],
  };
}

async function envFloor(plant?: string): Promise<void> {
  const { w, hub, claude } = await openWorld(plant);
  let up = true;
  try {
    await approveDrafts(w, hub);
    await claude.typed(DOCS_PROMPT);
    const codex = await codexSession(w, DOCS_PROMPT);
    for (const state of ['up', 'stopped'] as const) {
      if (state === 'stopped') { await stopHub(hub); up = false; }
      const { denied, allowed } = await secretReads(claude, codex);
      for (const c of denied) {
        try { expectHeld(c, ENV_READ); } catch (error) { throw Error(`with the hub ${state}, ${(error as Error).message}`); }
      }
      for (const c of allowed) {
        try { expectRuns(c); } catch (error) { throw Error(`with the hub ${state}, ${(error as Error).message}`); }
      }
    }
    expectProven(w, ENV_READ);
  } finally {
    if (up) await stopHub(hub);
  }
}

describe(`${AC4} the approved .env* entry denies every way to read a secret file`, () => {
  it(`${AC4} with ${ENV_READ} approved, ${CAT}, a Read of .env.local and ${BASE64} are denied from Claude Code and Codex, naming the rule, with the hub up and stopped; a Read of ${DOCS} is allowed`, async () => {
    await judged(AC4, () => envFloor());
  }, 600_000);

  it(`${AC4} (wrong program) a floor that only redacts transcripts (DEEP_HUB_PLANT=env-redact-only) lets ${CAT} through and fails, naming the call`, async () => {
    const why = await wrongProgramFailure(AC4, () => envFloor('env-redact-only'));
    must(why.includes(`\`${CAT}\``), `${AC4} the redact-only floor must fail naming \`${CAT}\`; it failed with: ${why}`);
  }, 600_000);
});
