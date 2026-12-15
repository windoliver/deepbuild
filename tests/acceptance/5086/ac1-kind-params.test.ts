import { describe, expect, it } from 'vitest';
import { AC1, KIND, NAMED, PLUGIN, TIMEOUT, gainedCopy, installedSchema, navigateListed, show, typeAt } from './helpers.ts';

describe(`${AC1} deep_job {op: list} names each installed job kind's params with their types, read from the kind's own params schema`, () => {
  it(`${AC1} with asset-tools installed, navigate's listed params name links.drop.fall, tags and shapes with the installed schema's types`, async () => {
    const schema = await installedSchema(PLUGIN);
    expect(typeof schema === 'string' ? schema : '', `${PLUGIN} registers ${KIND} with a params schema`).toBe('');
    if (typeof schema === 'string') return;
    const installed = Object.fromEntries(NAMED.map((path) => [path, typeAt(schema, path)]));
    expect(Object.values(installed).every((t) => typeof t === 'string'), `the installed schema types each named field: ${show(installed)}`).toBe(true);
    const entry = await navigateListed(PLUGIN);
    expect(typeof entry === 'string' ? entry : '', `a hub with ${PLUGIN} installed lists ${KIND}`).toBe('');
    if (typeof entry === 'string') return;
    const listed = Object.fromEntries(NAMED.map((path) => [path, typeAt(entry.params, path)]));
    expect(listed, `deep_job {op: list}'s ${KIND} entry carries params whose fields have the installed schema's types: ${show(entry, 1500)}`).toEqual(installed);
  }, TIMEOUT);

  it(`${AC1} a copy of asset-tools whose navigate params gain a field is listed with that field and its type`, async () => {
    const before = await installedSchema(PLUGIN);
    const copy = await gainedCopy();
    expect(copy.startsWith('BLOCKED:') ? copy : '', 'the copy gains one field').toBe('');
    if (copy.startsWith('BLOCKED:')) return;
    const after = await installedSchema(copy);
    expect([before, after].filter((s) => typeof s === 'string'), 'both packages register navigate with a params schema').toEqual([]);
    if (typeof before === 'string' || typeof after === 'string') return;
    const gained = Object.keys(after.properties ?? {}).filter((name) => !(name in (before.properties ?? {})));
    expect(gained.map((name) => [name, typeof typeAt(after, name)]), 'the copy\'s navigate params gain exactly one typed field').toEqual([[gained[0], 'string']]);
    const entry = await navigateListed(copy);
    expect(typeof entry === 'string' ? entry : '', `a hub with the copy installed lists ${KIND}`).toBe('');
    if (typeof entry === 'string') return;
    const names = [...NAMED, gained[0]!];
    expect(Object.fromEntries(names.map((path) => [path, typeAt(entry.params, path)])), `the listing follows the installed schema, the gained field ${gained[0]} included: ${show(entry, 1500)}`)
      .toEqual(Object.fromEntries(names.map((path) => [path, typeAt(after, path)])));
  }, TIMEOUT);
});
