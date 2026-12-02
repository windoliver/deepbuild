import { beforeAll, describe, expect, it } from 'vitest';
import { SCRIPT_CALL, SCRIPT_PROPERTY } from './fixtures.ts';
import { AC, atlasSets, boardDoc, brief, checkDoc, createOps, importLayer, importScript, isObj, jsonOutput, openWorld, outputsOf, revisions, showDocument, showPatch, TIMEOUT, type Line, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);
const must = <T>(v: T | string, what: string): T => { expect(typeof v === 'string' ? v : '', what).toBe(''); return v as T; };
const LEVEL = 'level';
function levelDoc(item: Line, fragment: Line): Line {
  const doc = boardDoc();
  const { layer: _layer, ...mine } = item;
  return { ...doc, ...(isObj(fragment['assets']) ? { assets: fragment['assets'] } : {}), items: { ...doc['items'], [LEVEL]: { ...mine, id: LEVEL, name: 'Level', order: 'a1' } } };
}

describe(`${AC[2]} a tile map's fragment changes nothing until a patch shows it, a script property comes back as an issue, and an output named before its checks is refused naming the item`, () => {
  it('the import leaves the document as it was; the fragment passes the document check, names the import\'s atlas, and a patch of it makes the next revision', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const shown = must(await showDocument(world, boardDoc()), 'the board shown');
    expect(shown['outcome'], `the board is presented: ${brief(shown)}`).toBe('presented');
    const before = must(await revisions(world), 'the board\'s revisions');

    const ran = must(await importLayer(world, 'Ground'), 'a reply');
    const fragment = must(jsonOutput(world, ran.outcome, 'fragment'), 'the fragment');
    expect(must(await revisions(world), 'the revisions after the import'), 'the import makes no revision').toEqual(before);

    const sets = atlasSets(fragment);
    expect(sets.length, `the fragment holds an atlas tile set: ${brief(fragment, 600)}`).toBeGreaterThan(0);
    expect(sets.map((s) => s['params']['atlas']['asset']), 'each names the import\'s atlas output by hash').toEqual(sets.map(() => outputsOf(ran.outcome)['atlas']));
    const checked = must(checkDoc(fragment, world.evidence), 'the fragment checked');
    expect(checked.reply['ok'], `the fragment passes the document check: ${brief(checked.reply['issues'] ?? checked.reply)}`).toBe(true);

    const rev = Math.max(...before.map((r) => Number(r['rev'])));
    const patched = must(await showPatch(world, rev, createOps(fragment)), 'the patch shown');
    expect(patched['outcome'], `the patch applies: ${brief(patched)}`).toBe('applied');
    const after = must(await revisions(world), 'the revisions after the patch');
    expect(after.length, 'the patch, and only the patch, makes a revision').toBe(before.length + 1);
  }, TIMEOUT);

  it('a map that carries a script property comes back with an issue naming it, and no output holds the script', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const ran = must(await importScript(world), 'a reply');
    const report = must(jsonOutput(world, ran.outcome, 'report'), 'the report');
    const issues = Array.isArray(report['issues']) ? (report['issues'] as unknown[]).filter(isObj) : [];
    expect(issues.some((i) => JSON.stringify(i).includes(SCRIPT_PROPERTY)), `an issue names ${SCRIPT_PROPERTY}: ${brief(report)}`).toBe(true);
    for (const name of Object.keys(outputsOf(ran.outcome))) {
      if (name === 'report') continue;
      const out = jsonOutput(world, ran.outcome, name);
      expect(typeof out === 'string' ? '' : JSON.stringify(out), `the ${name} output doesn't carry the script`).not.toContain(SCRIPT_CALL);
    }
  }, TIMEOUT);

  it('an item naming the import\'s atlas before that hub ran its checks is refused naming the item, and presented once the import has passed them', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const elsewhere = must(await importLayer(world, 'Top'), 'the import in another hub');
    const fragment = must(jsonOutput(world, elsewhere.outcome, 'fragment'), 'its fragment');
    const set = atlasSets(fragment)[0];
    expect(set, 'an atlas tile set').toBeDefined();

    const fresh = must(await openWorld(), 'a second hub, its store empty');
    const refused = must(await showDocument(fresh, levelDoc(set!, fragment)), 'the item shown');
    expect(refused['outcome'], `refused: ${brief(refused)}`).toBe('refused');
    expect(JSON.stringify(refused), 'the refusal names the item').toContain(`items/${LEVEL}`);
    expect(must(await revisions(fresh), 'its revisions'), 'no revision').toEqual([]);

    must(jsonOutput(fresh, must(await importLayer(fresh, 'Top'), 'the import in this hub').outcome, 'fragment'), 'its fragment');
    const shown = must(await showDocument(fresh, levelDoc(set!, fragment)), 'the item shown again');
    expect(shown['outcome'], `presented once the checks passed: ${brief(shown)}`).toBe('presented');
  }, TIMEOUT);
});
