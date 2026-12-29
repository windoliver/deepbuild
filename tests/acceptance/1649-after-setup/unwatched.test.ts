import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { SECOND, addCodexBinary, codexItemsOf, doctorItems, makeWorld, removeWorlds, setUpWithoutCodex, shown, tilde, writeCodexSession } from './world.ts';

const TAG = '#1649.bc21a6ee';

afterAll(removeWorlds);

describe(`${TAG} Codex sessions that ran unwatched`, () => {
  it(`${TAG} two Codex session files written after the binary appeared, with no hook record, read 2 Codex sessions ran unwatched, naming both`, async () => {
    const w = makeWorld();
    await setUpWithoutCodex(w);
    const now = Date.now();
    const before = writeCodexSession(w, new Date(now - 120 * SECOND), randomUUID());
    addCodexBinary(w, new Date(now - 60 * SECOND));
    const after = [writeCodexSession(w, new Date(now - 30 * SECOND), randomUUID()), writeCodexSession(w, new Date(now - 10 * SECOND), randomUUID())];
    const { ran, items } = await doctorItems(w);
    const codex = codexItemsOf(items);
    const row = codex.find((i) => i.item === 'codex.hooks' && i.code === 'not_set_up');
    expect(row, tilde(`deep doctor --json lists no codex.hooks not_set_up row, so the sessions ${after.join(', ')} ran unwatched unsaid; its Codex items: ${JSON.stringify(codex)}; ${shown(ran)}`)).toBeDefined();
    const text = String(row!.evidence);
    expect(text, tilde(`the row must read "2 Codex sessions ran unwatched" for ${after.join(', ')}, written after the binary appeared with no hook record: ${JSON.stringify(row)}`)).toContain('2 Codex sessions ran unwatched');
    for (const name of after) expect(text, tilde(`the row must name the unwatched session ${name}: ${JSON.stringify(row)}`)).toContain(name);
    expect(text, tilde(`the row must not count ${before}, written before the binary appeared: ${JSON.stringify(row)}`)).not.toContain(before);
  }, 600 * SECOND);
});
