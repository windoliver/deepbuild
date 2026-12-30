import { describe, expect, test } from 'vitest';
import { CONTEXT_ACTIONS, CONTROL_KINDS, contextDoc, indexByName } from './fixtures.ts';
import {
  actionEntry, actionsOn, appendedOf, arr, binOf, criterion, DOC, isObject, issuesOf, MS, named, none, obj, P1, P2, prebuild, presented,
  runShowWith, same, scenario, sealRefusalOf, Script, show, TIMEOUT, useTemp, VIEW_CENTRE,
} from './helpers.ts';

const AC2 = criterion(2, 'A build without the logic module seals with every control kind; in it, a document whose actions control takes context: mode, a logic array, is refused with module_missing naming logic, while the same document with context: none opens and a W press writes north\'s index; and a planted actions operator that reads the logic array directly, not through the column view, is refused at that build\'s seal, naming the read');

const temp = useTemp();
prebuild('no-logic', 'no-logic-reads');

const NORTH = indexByName(CONTEXT_ACTIONS, 'north');

describe(AC2, () => {
  test(`${AC2} the build without logic seals with every control kind, refuses context: rules.mode with module_missing naming logic, and with context: none a W press writes north's index by name, ${NORTH}`, () => {
    expect(NORTH, 'north sorts third among close, inventory, north and up').toBe(2);
    const bin = binOf('no-logic');
    const s = new Script();
    const registry = s.call({ call: 'registry' }, 1);
    const registries = s.call({ call: 'registries' }, 2);
    const withMode = s.call({ call: 'deep_show', session: 'sess-543', doc: DOC(1), document: contextDoc('rules.mode'), include: ['issues'] }, 3);
    const withNone = s.call({ call: 'deep_show', session: 'sess-543', doc: DOC(2), document: contextDoc('none'), include: ['issues'] }, 4);
    s.click(VIEW_CENTRE, 90 * MS);
    const w = s.key('KeyW', 'w', 100 * MS);
    const replies = runShowWith(bin, scenario(temp(), [{ doc: DOC(1), panel: 'p2' }, { doc: DOC(2) }], s.calls, { panels: { p1: P1, p2: P2 } }), 'the build without logic');

    const modules = arr(replies[registry]!['modules'], 'registry.modules').map(String);
    expect(modules, `the build without logic seals without the logic module: ${show(modules)}`).not.toContain('logic');
    const control = arr(replies[registries]!['registries'], 'registries').filter(isObject).find((r) => r['name'] === 'control@1');
    expect(control, `the build without logic lists the registry control@1: ${show(replies[registries], 800)}`).toBeDefined();
    const names = arr(control!['entries'], 'control@1.entries').filter(isObject).map((e) => String(e['name']));
    none(CONTROL_KINDS.filter((k) => !names.includes(k)).map((k) => `control@1 in the build without logic lacks the kind ${k}; it holds ${names.join(', ')}`), 'the build without logic seals with every control kind');

    const refused = replies[withMode]!;
    const missing = issuesOf(refused).filter((i) => i['code'] === 'module_missing');
    expect([refused['outcome'], missing.length > 0], `context: rules.mode is refused with module_missing: ${show(refused, 2000)}`).toEqual(['refused', true]);
    expect(missing.some((i) => /\blogic\b/.test(JSON.stringify(i))), `module_missing names logic: ${show(missing)}`).toBe(true);

    presented(replies[withNone]!, 'the same document with context: none');
    const written = actionsOn(appendedOf(replies[w]!, 'the W press'), 'moves');
    expect(written.length, `the W press writes one entry on moves: ${written.map(named).join('; ') || 'none'}`).toBe(1);
    expect(same(written[0]!.value, actionEntry(NORTH)), `the W press writes north's index by name, ${NORTH}, never as written: ${named(written[0]!)}`).toBe(true);
  }, TIMEOUT);

  test(`${AC2} a planted actions operator reading logic.mode directly is refused at the seal of the build without logic, naming the read`, () => {
    const raw = sealRefusalOf(binOf('no-logic-reads'), 'the build without logic with the planted actions operator');
    const text = JSON.stringify(obj(raw, 'the refusal'));
    expect(/logic\.mode/.test(text), `the seal's refusal names the read logic.mode: ${show(raw)}`).toBe(true);
  }, TIMEOUT);
});
