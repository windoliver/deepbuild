import { afterAll, describe, expect, it } from 'vitest';
import {
  AC2, AC3, AC5, ClaudeSession, CodexSession, GAMEPLAY_FILE, GAMEPLAY_RULE, UI_FILE, UI_RULE, callsShown, cleanup, eventsUntil, gameWorld, heardAt, notices,
  ofSession, ruleOnPage, startHub, stopHub, syncRules, toldIn, type Ev, type Hub, type World,
} from './helpers.ts';

afterAll(cleanup, 180_000);

const gameplayHandle = async (w: World): Promise<string | undefined> => ruleOnPage((await syncRules(w)).page, GAMEPLAY_FILE, GAMEPLAY_RULE)?.handle;
const naming = (events: readonly Ev[], handle: string | undefined): Ev[] => events.filter((e) => handle !== undefined && Array.isArray(e.data?.rules) && e.data.rules.includes(handle));
const posShown = (events: readonly Ev[]): string => events.map((e) => `log_pos ${e.log_pos} ${JSON.stringify(e.data)}`).join('; ') || 'none';

describe('#1292 a path-scoped rule reaches each session at its scope\'s first touch', () => {
  it(`${AC2} a Claude Code session whose third tool call is a Write that creates src/gameplay/combat.ts, with no earlier Read in scope, gets the gameplay rule once at that call and not again at its fourth call in scope`, async () => {
    const w = gameWorld();
    const hub: Hub = await startHub(w);
    try {
      const s = new ClaudeSession(w);
      await s.start();
      const handle = await gameplayHandle(w);
      await s.typed('add a combat module');
      await s.read('README.md');
      await s.read('data/gameplay/combat.json');
      await s.write('src/gameplay/combat.ts', 'export const damage = 0;\n');
      await s.edit('src/gameplay/combat.ts', 'damage = 0', 'damage = 1');
      expect(heardAt(s.calls, GAMEPLAY_RULE), `AC2 session ${s.id} must get "${GAMEPLAY_RULE}" (${GAMEPLAY_FILE}) once, at its third call, the Write that creates src/gameplay/combat.ts, and not at its fourth, the Edit of that file (calls 1 to 4: Read README.md, Read data/gameplay/combat.json, Write, Edit); the PreToolUse replies were ${callsShown(s.calls)}`).toEqual([false, false, true, false]);
      expect(toldIn(s.fired, GAMEPLAY_RULE), `AC2 session ${s.id} is told the rule once, by that call's PreToolUse, and in no start slice or prompt`).toEqual(['PreToolUse']);
      const log = await eventsUntil(hub, (e) => naming(notices(e, s.id), handle).length > 0);
      const given = naming(notices(log, s.id), handle);
      expect(given.length, `AC2 session ${s.id}'s record names the notice once: a session.rules_delivered via notice naming ${String(handle)}; its notices: ${posShown(notices(log, s.id))}`).toBe(1);
      expect(Number.isInteger(given[0]!.data.pos) && given[0]!.data.pos > 0, `AC2 the notice names the log position its rule was read at: ${posShown(given)}`).toBe(true);
    } finally {
      await stopHub(hub);
    }
  }, 900_000);

  it(`${AC3} a Codex session that edits src/gameplay/x.ts in the same repo gets the same rule once`, async () => {
    const w = gameWorld();
    const hub: Hub = await startHub(w);
    try {
      await new ClaudeSession(w).start();
      const handle = await gameplayHandle(w);
      const c = new CodexSession(w);
      await c.start();
      await c.typed('tune the gameplay numbers');
      await c.bash('git status');
      await c.edit('src/gameplay/x.ts', "export const name = 'src/gameplay/x.ts';", "export const name = 'x';");
      await c.edit('src/gameplay/x.ts', "export const name = 'x';", "export const name = 'y';");
      expect(heardAt(c.calls, GAMEPLAY_RULE), `AC3 Codex session ${c.id} must get "${GAMEPLAY_RULE}" (${GAMEPLAY_FILE}) once, at its first apply_patch of src/gameplay/x.ts, and not at its second (calls 1 to 3: Bash git status, apply_patch, apply_patch); the PreToolUse replies were ${callsShown(c.calls)}`).toEqual([false, true, false]);
      expect(toldIn(c.fired, GAMEPLAY_RULE), `AC3 Codex session ${c.id} is told the rule once in all its hooks`).toEqual(['PreToolUse']);
      const log = await eventsUntil(hub, (e) => naming(notices(e, c.id), handle).length > 0);
      const given = naming(notices(log, c.id), handle);
      expect(given.length, `AC3 Codex session ${c.id}'s record names the notice once, naming ${String(handle)}: ${posShown(notices(log, c.id))}`).toBe(1);
      expect(Number.isInteger(given[0]!.data.pos) && given[0]!.data.pos > 0, `AC3 the notice names the log position its rule was read at: ${posShown(given)}`).toBe(true);
    } finally {
      await stopHub(hub);
    }
  }, 900_000);

  it(`${AC5} a rule Claude Code loaded natively (an InstructionsLoaded event for the file) is not sent again as a notice in that session`, async () => {
    const w = gameWorld();
    const hub: Hub = await startHub(w);
    try {
      const s = new ClaudeSession(w);
      await s.start();
      await s.typed('add a combat module and a menu');
      await s.write('src/gameplay/combat.ts', 'export const damage = 0;\n');
      await s.edit('src/ui/menu.ts', "export const name = 'src/ui/menu.ts';", "export const name = 'menu';");
      await s.start('compact');
      const loaded = await s.instructionsLoaded(GAMEPLAY_FILE, 'compact');
      await s.typed('carry on');
      await s.edit('src/gameplay/combat.ts', 'damage = 0', 'damage = 1');
      await s.edit('src/ui/menu.ts', "export const name = 'menu';", "export const name = 'main menu';");
      const gameplay = heardAt(s.calls, GAMEPLAY_RULE);
      expect(gameplay.filter(Boolean).length, `AC5 "${GAMEPLAY_RULE}" (${GAMEPLAY_FILE}) must reach session ${s.id} as a notice once, at the Write that creates src/gameplay/combat.ts: after the compaction Claude Code reported loading ${GAMEPLAY_FILE} natively (InstructionsLoaded, load_reason compact), so a notice at the Edit after it sends the rule twice. Heard at calls ${JSON.stringify(gameplay)} (Write, Edit menu, Edit combat, Edit menu); the PreToolUse replies were ${callsShown(s.calls)}`).toBe(1);
      expect(gameplay, `AC5 the one notice of "${GAMEPLAY_RULE}" rides the Write, the scope's first touch`).toEqual([true, false, false, false]);
      expect(heardAt(s.calls, UI_RULE), `AC5 "${UI_RULE}" (${UI_FILE}), which Claude Code never reported loading, reaches session ${s.id} at its first touch and once more after the compaction: ${callsShown(s.calls)}`).toEqual([false, true, false, true]);
      const log = await eventsUntil(hub, (e) => ofSession(e, s.id, 'session.loaded').length > 0);
      const loads = ofSession(log, s.id, 'session.loaded');
      const files = loads.flatMap((e) => (Array.isArray(e.data?.files) ? e.data.files : []).map((f: { path?: string; reason?: string }) => ({ path: String(f.path), reason: f.reason ?? e.data.reason })));
      expect(files.filter((f) => f.path.endsWith(GAMEPLAY_FILE)), `AC5 session ${s.id}'s record holds the native load of ${GAMEPLAY_FILE} with its reason (a session.loaded event naming the file and load_reason compact); the InstructionsLoaded hook ran ${JSON.stringify(loaded.stdout.slice(0, 200))} ${JSON.stringify(loaded.stderr.slice(0, 300))}, and the session's loads are ${JSON.stringify(loads.map((e) => e.data))}`).toEqual([{ path: `${w.repo}/${GAMEPLAY_FILE}`, reason: 'compact' }]);
    } finally {
      await stopHub(hub);
    }
  }, 900_000);
});
