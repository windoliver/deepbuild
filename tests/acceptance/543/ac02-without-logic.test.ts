import { describe, expect, it } from 'vitest';
import {
  DOC, LEAVE_OUT_LOGIC, PLANTED_ACTIONS_FEATURE, Script, TIMEOUT, appendedOf, arr, atStep, binOf, criterion, declared, errorsOf, isObject, named, none, prebuild, runShowWith,
  same, scenario, sealRefusalOf, show, str, useTemp, word, type JsonObject,
} from './helpers.ts';
import { CONTROL_KINDS, contextDoc } from './fixtures.ts';

const CRITERION = "A build without the logic module seals with every control kind; in it, a document whose actions control takes context: mode, a logic array, is refused with module_missing naming logic, while the same document with context: none opens and a W press writes north's index; and a planted actions operator that reads the logic array directly, not through the column view, is refused at that build's seal, naming the read";
const AC = criterion(2, CRITERION);

prebuild('no-logic', 'no-logic-reads');
const temp = useTemp();

const NORTH = 0;

function controlKinds(reply: JsonObject): string[] {
  const row = arr(reply['registries'], 'registries').filter(isObject).find((o) => o['kind'] === 'registry' && o['name'] === 'control@1');
  expect(row, 'deep://registries lists the registry control@1').toBeDefined();
  return arr(row!['entries'], 'control@1.entries').filter(isObject).map((e) => str(e['name'], 'an entry\'s name'));
}

describe(`${AC} the build without the logic module`, () => {
  it(`${AC} a build without the logic module seals with every control kind; in it a document whose actions control takes context: mode, a logic array, is refused with module_missing naming logic, while the same document with context: none opens and a W press writes north's index`, () => {
    const evidence = temp();
    const s = new Script();
    const registry = s.call({ call: 'registry' }, 1);
    const registries = s.call({ call: 'registries' }, 2);
    const refused = s.present(DOC(1), contextDoc('rules.mode'));
    const r = runShowWith(binOf('no-logic'), scenario(evidence, [{ doc: DOC(1) }], s.calls), `deep-show --features ${LEAVE_OUT_LOGIC}, the document with context: rules.mode`);
    const q = new Script();
    const opened = q.present(DOC(2), contextDoc('none'));
    const press = q.key('KeyW', 'w', atStep(100));
    const r2 = runShowWith(binOf('no-logic'), scenario(evidence, [{ doc: DOC(2) }], q.calls), `deep-show --features ${LEAVE_OUT_LOGIC}, the same document with context: none`);
    const failures: string[] = [];

    const modules = arr(r[registry]!['modules'], 'the registry\'s modules').map((m) => str(m, 'a module'));
    if (modules.includes('logic')) failures.push(`the build holds the logic module: ${modules.join(', ')}`);
    if (!modules.includes('input')) failures.push(`the build holds no input module: ${modules.join(', ')}`);
    const kinds = controlKinds(r[registries]!);
    const missing = CONTROL_KINDS.filter((k) => !kinds.includes(k));
    if (missing.length) failures.push(`the build without logic seals control@1 without ${missing.join(', ')}: it holds ${kinds.length} entries (${kinds.join(', ')}), want every control kind, ${CONTROL_KINDS.length}`);

    const reply = r[refused]!;
    if (reply['outcome'] !== 'refused') failures.push(`the document whose actions control takes context: rules.mode is ${String(reply['outcome'])}, want refused`);
    const naming = errorsOf(reply).filter((x) => x['code'] === 'module_missing' && word('logic').test(JSON.stringify(x)));
    if (naming.length === 0) failures.push(`no error module_missing names logic; the errors: ${show(errorsOf(reply), 1500)}`);

    const plain = r2[opened]!;
    if (plain['outcome'] !== 'presented' || errorsOf(plain).length) failures.push(`the same document with context: none is ${String(plain['outcome'])}, want presented with no error: ${show(errorsOf(plain), 1200)}`);
    const wrote = Array.isArray(r2[press]!['appended']) ? appendedOf(r2[press]!, 'the W press') : [];
    if (wrote.length !== 1 || wrote[0]!.control !== 'moves' || !same(wrote[0]!.value, { action: NORTH, repeat: 0 })) failures.push(`the W press writes ${wrote.map(named).join('; ') || `nothing (${show(r[press], 400)})`}, want one entry of moves holding north's index ${NORTH}`);
    none(failures, 'the build without the logic module');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED_ACTIONS_FEATURE}: an actions operator that reads the logic array directly, not through the column view, is refused at that build's seal, naming the read`, () => {
    expect(declared(PLANTED_ACTIONS_FEATURE), `deep-show declares the cargo feature ${PLANTED_ACTIONS_FEATURE} (README: Planted programs)`).toBe(true);
    const [sealed] = runShowWith(binOf('no-logic'), { evidence: temp(), calls: [{ call: 'registries' }] }, `deep-show --features ${LEAVE_OUT_LOGIC}`);
    expect(controlKinds(sealed!), 'the build without logic and without the planted operator seals with the actions kind').toContain('actions');
    const refusal = sealRefusalOf(binOf('no-logic-reads'), ['run'], `deep-show --features ${LEAVE_OUT_LOGIC},${PLANTED_ACTIONS_FEATURE}`);
    expect(refusal.modules, `the refusal names the input module, whose operator reads: ${show(refusal.raw)}`).toContain('input');
    expect(/(^|[^A-Za-z0-9_])logic\.[A-Za-z0-9_.]+/.test(JSON.stringify({ arrays: refusal.arrays, what: refusal.what })), `the refusal names the read, a logic array: ${show(refusal.raw)}`).toBe(true);
  }, TIMEOUT);
});
