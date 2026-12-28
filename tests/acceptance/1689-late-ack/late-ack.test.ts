import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CLAUDE_CODE, HERON, ID, twoSessionsOneProcess } from './helpers.ts';

const scratch = realpathSync(mkdtempSync('/tmp/dh1689late-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe(`${ID} a deep_* call from a deep mcp serving two sessions binds by the PreToolUse stamped for it`, () => {
  for (const agent of [CLAUDE_CODE, HERON]) {
    it(`${ID} ${agent.name}: a call whose PreToolUse was let through on a late acknowledgement and spooled marked late still binds to that session and claims for it, as a live-acknowledged one does`, async () => {
      const got = await twoSessionsOneProcess(agent, join(scratch, agent.agent));
      expect(got.liveCall.isError, `${ID} ${agent.name}: the live-stamped deep_claim must bind to session A: ${JSON.stringify(got.liveCall.value)}`).toBe(false);
      expect(got.lateRecorded, `${ID} ${agent.name}: the spooled PreToolUse must be recorded as a tool.before marked late`).toBe(true);
      expect(got.lateCall.isError, `${ID} ${agent.name}: the deep_claim after the late-spooled PreToolUse must bind to session B, not be refused: ${JSON.stringify(got.lateCall.value)}`).toBe(false);
      expect(got.claims, `${ID} ${agent.name}: each claim acts for the session its PreToolUse was stamped for`).toEqual([got.a, got.b]);
    }, 120_000);
  }
});
