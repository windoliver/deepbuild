import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { SECOND, addCodexBinary, codexItemsOf, doctorItems, makeWorld, removeWorlds, setUpWithoutCodex, shown, tilde } from './world.ts';

const TAG = '#1649.fde316a2';

afterAll(removeWorlds);

describe(`${TAG} Codex installed after setup`, () => {
  it(`${TAG} deep doctor fails codex.hooks with not_set_up, naming the codex binary added after a setup that found none`, async () => {
    const w = makeWorld();
    const setup = await setUpWithoutCodex(w);
    expect(existsSync(join(w.codex, 'hooks.json')), `setup ran with no codex on the PATH, so it writes no Codex hooks: ${shown(setup)}`).toBe(false);
    const binary = addCodexBinary(w, new Date(Date.now() - 60 * SECOND));
    const { ran, items } = await doctorItems(w);
    const codex = codexItemsOf(items);
    const notSetUp = codex.filter((i) => i.item === 'codex.hooks' && i.code === 'not_set_up');
    expect(notSetUp, tilde(`deep doctor --json lists no codex.hooks item with code not_set_up for ${binary}, added after setup; its Codex items: ${JSON.stringify(codex)}; ${shown(ran)}`)).toHaveLength(1);
    expect(notSetUp[0]!.level, tilde(`codex.hooks not_set_up must fail: ${JSON.stringify(notSetUp[0])}`)).toBe('fail');
    expect(String(notSetUp[0]!.evidence), tilde(`codex.hooks not_set_up must name the binary ${binary}: ${JSON.stringify(notSetUp[0])}`)).toContain(binary);
    expect(ran.code, `a failing item makes deep doctor exit 1: ${shown(ran)}`).toBe(1);
  }, 600 * SECOND);
});
