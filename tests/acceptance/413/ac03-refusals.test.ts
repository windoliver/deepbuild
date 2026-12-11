import { describe, expect, it } from 'vitest';
import { MENU_BRAIN, MENU_PROGRAM, menuDoc, uiPack, writePackFolder, type PackOptions } from './widgets.ts';
import {
  AC, DOC, PACK_AT, PATCH, Script, TIMEOUT, binOf, failsNaming, isObject, issuesOf, mentions, none, obj, packRowOf, prebuild, presented,
  runShow, scenario, show, strings, useTemp, type JsonObject,
} from './helpers.ts';

prebuild('deep-show');
const temp = useTemp();
const D = DOC(3);
const namesStep = (raw: JsonObject): boolean => strings(raw).some((s) => s === 'brain' || /(^|\/)steps\/brain(\/|$)/.test(s));

function packRefusal(o: PackOptions, planted?: string): { state: string; errors: JsonObject[]; hash: string } {
  const pack = uiPack(o);
  const s = new Script();
  const listed = s.packs();
  const r = runShow(binOf('deep-show'), scenario(temp(), [D], writePackFolder(temp(), pack), s.calls, planted), `the pack check of ${PACK_AT} (${show(o)})`);
  const row = packRowOf(r[listed]!, 'packs');
  return { state: row.state, errors: row.issues.filter((i) => i.severity === 'error' && i.code !== 'unknown_field').map((i) => i.raw), hash: pack.menu.sha };
}
function stepRefusalFailures(planted?: string): string[] {
  const got = packRefusal({ menuCarried: false }, planted);
  if (got.state !== 'refused') return [`${PACK_AT}, whose ui.menu@1 step brain names ${MENU_PROGRAM} at ${got.hash} without its bytes, is ${got.state}, not refused`];
  if (got.errors.some((e) => namesStep(e) && mentions(e, got.hash))) return [];
  return [`no error of the refused ${PACK_AT} names the step brain and the hash ${got.hash}: ${show(got.errors, 2000)}`];
}

describe(`${AC[3]} refusals at pack check, a patch to a derived logic item, and deep_query's row`, () => {
  it(`${AC[3]} a logic step naming a program hash the pack doesn't carry is refused naming the step and the hash; a program with no fixture fails the pack naming it`, () => {
    const failures = stepRefusalFailures();
    const bare = packRefusal({ listFixtures: false });
    if (bare.state !== 'refused') failures.push(`${PACK_AT} with list_brain@1 carrying no fixture is ${bare.state}, not refused`);
    else if (!bare.errors.some((e) => mentions(e, 'list_brain@1'))) failures.push(`no error of the refused ${PACK_AT} names list_brain@1, the program with no fixture: ${show(bare.errors, 2000)}`);
    none(failures, 'the pack check\'s refusals');
  }, TIMEOUT);

  it(`${AC[3]} an agent's patch to menu1.brain is refused with derived_item, and deep_query lists menu1.brain with ui.menu_brain@1 and its hash`, () => {
    const pack = uiPack();
    const s = new Script();
    const shown = s.present(D, menuDoc());
    const patched = s.patch(D, PATCH(1), 0, [{ op: 'set', id: MENU_BRAIN, path: `items/${MENU_BRAIN}/params/step_rate`, value: 30 }]);
    const asked = s.query(D, MENU_BRAIN);
    const r = runShow(binOf('deep-show'), scenario(temp(), [D], writePackFolder(temp(), pack), s.calls), 'the menu, patched and queried');
    presented(r[shown]!, 'the menu document');
    expect(r[patched]!['outcome'], `the agent's patch to ${MENU_BRAIN} is refused: ${show(r[patched])}`).toBe('refused');
    const derived = issuesOf(r[patched]!, 'the patch').filter((i) => i.code === 'derived_item');
    expect(derived.some((i) => i.ids.includes(MENU_BRAIN) || mentions(i.raw, MENU_BRAIN)), `a derived_item error names ${MENU_BRAIN}: ${show(r[patched]!['issues'])}`).toBe(true);
    const logic = obj(r[asked]!['logic'], `deep_query's logic rows (${show(r[asked])})`);
    const row = logic[MENU_BRAIN];
    expect(isObject(row), `deep_query lists ${MENU_BRAIN}: ${show(logic)}`).toBe(true);
    expect(mentions(row, MENU_PROGRAM), `deep_query's row of ${MENU_BRAIN} names ${MENU_PROGRAM}: ${show(row)}`).toBe(true);
    expect(mentions(row, pack.menu.sha), `deep_query's row of ${MENU_BRAIN} names the program's hash ${pack.menu.sha}: ${show(row)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[3]} planted pack_check_skips_logic_steps never resolves a recipe's logic step at pack check, so no refusal names the step and the hash`, () => {
    failsNaming(stepRefusalFailures('pack_check_skips_logic_steps'), [/step brain/], 'the pack check under pack_check_skips_logic_steps');
  }, TIMEOUT);
});
