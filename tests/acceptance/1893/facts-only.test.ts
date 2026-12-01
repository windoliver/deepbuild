import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  LIMIT_MS, addEntries, buildDeepHook, cleanup, copyFacts, decision, guardEntry, hook, hubWrittenHome, isObj, matchMode, payload,
  shown, stopHub, type Home, type Obj,
} from './helpers.ts';

let BIN = '';
beforeAll(async () => { BIN = await buildDeepHook(); }, LIMIT_MS);
afterEach(cleanup, 60_000);

const GUARD = 'guard-1893-facts-only';

function withTool(agentFile: string, tool: string, kind: string, field: string): string {
  return copyFacts((file, facts) => {
    if (file !== agentFile) return;
    const kinds = facts.toolKinds as Obj;
    kinds.tools = { ...(kinds.tools as Obj), [tool]: kind };
    const detail = facts.toolDetail as Obj;
    detail.paths = { ...(isObj(detail.paths) ? detail.paths : {}), [tool]: field };
  });
}

async function guarded(facts: string, match: (h: Home) => string): Promise<{ h: Home; rules: Obj }> {
  const { h, hub, rules } = await hubWrittenHome({ DEEP_HUB_TEST_FACTS: facts });
  await stopHub(hub);
  addEntries(h, { [GUARD]: guardEntry(match(h), 'block', true) });
  return { h, rules };
}

describe('#1893.ccda1246 a path guard holds for a tool input added only to a facts file, with no Rust edit', () => {
  it('#1893.ccda1246 a write tool added only to claude-code.facts.json: deep-hook\'s real hook denies its write into the guarded folder, naming the guard, and lets its write elsewhere through; the same build with the facts as shipped lets it through', async () => {
    const added = await guarded(withTool('claude-code.facts.json', 'Stamp', 'write', 'tool_input.target'), (h) => `write:${h.probe}/*`);
    const tools = added.rules.tools;
    expect(isObj(tools) && 'Stamp' in tools, `the hub, reading facts that list Stamp, must write it into rules.json's tools member; rules.json has tools ${JSON.stringify(tools)}`).toBe(true);
    const into = await hook(BIN, added.h, 'claude-code', payload(added.h, 'Stamp', { target: added.h.inside }));
    expect(decision(into), `Stamp writing ${added.h.inside} must be denied by ${GUARD} (write:${added.h.probe}/*) with the hub away: ${shown(into)}`).toBe('deny');
    expect(`${into.stdout}\n${into.stderr}`, `the denial must name the guard: ${shown(into)}`).toContain(GUARD);
    const elsewhere = await hook(BIN, added.h, 'claude-code', payload(added.h, 'Stamp', { target: added.h.outside }));
    expect(decision(elsewhere), `Stamp writing ${added.h.outside}, outside the guarded folder, must be let through: ${shown(elsewhere)}`).toBe('allow');
    const shipped = await guarded(copyFacts(), (h) => `write:${h.probe}/*`);
    const unlisted = await hook(BIN, shipped.h, 'claude-code', payload(shipped.h, 'Stamp', { target: shipped.h.inside }));
    expect(decision(unlisted), `with the facts as shipped, which don't list Stamp, the same deep-hook must let Stamp's write through, so the facts entry alone made the guard hold: ${shown(unlisted)}`).toBe('allow');
  }, LIMIT_MS);

  it('#1893.ccda1246 a read tool added only to pi.facts.json: deep-hook\'s match mode, as pi reads each call, matches its read of the guarded folder and denies it with the hub away, and not its read elsewhere; with the facts as shipped it matches neither', async () => {
    const added = await guarded(withTool('pi.facts.json', 'peek', 'read', 'tool_input.path'), (h) => `read:${h.probe}/*`);
    const call = (h: Home, path: string): Obj => ({ cwd: h.work, hook_event_name: 'PreToolUse', tool_name: 'peek', tool_input: { path } });
    const [into, elsewhere] = await matchMode(BIN, added.h, [call(added.h, added.h.inside), call(added.h, added.h.outside)]);
    expect(into!.matched, `peek reading ${added.h.inside} must match ${GUARD} (read:${added.h.probe}/*): ${JSON.stringify(into)}`).toContain(GUARD);
    expect(into!.denials.some((d) => d.includes(GUARD)), `peek reading ${added.h.inside} must be denied by ${GUARD} with the hub away: ${JSON.stringify(into)}`).toBe(true);
    expect(elsewhere!.matched, `peek reading ${added.h.outside} must not match ${GUARD}: ${JSON.stringify(elsewhere)}`).not.toContain(GUARD);
    const shipped = await guarded(copyFacts(), (h) => `read:${h.probe}/*`);
    const [unlisted] = await matchMode(BIN, shipped.h, [call(shipped.h, shipped.h.inside)]);
    expect(unlisted!.matched, `with the facts as shipped, which don't list peek, the same deep-hook must not match its read, so the facts entry alone made the guard hold: ${JSON.stringify(unlisted)}`).not.toContain(GUARD);
  }, LIMIT_MS);
});
