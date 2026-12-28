import { describe, expect, it } from 'vitest';
import { KIND, PARAMS, isObject, kinds, show, useDeepShow } from './helpers.ts';

const ID = '#4913.eb4227d7';
const build = useDeepShow();

describe(`${ID} deep_kinds describes mark.bar@1`, () => {
  it(`${ID} deep_kinds op: field for mark.bar@1 names anchor, offset (px), fill (a column), hide_at (0.99) and role, each with its default`, () => {
    const reply = kinds(build(), { op: 'field', path: KIND });
    const lines = Array.isArray(reply['lines']) ? reply['lines'].filter(isObject) : [];
    const by = new Map(lines.map((l) => [String(l['name']), l]));
    expect([...by.keys()].sort(), `${ID}: the params deep_kinds lists for ${KIND}: ${show(reply)}`).toEqual([...PARAMS].sort());
    for (const name of PARAMS) {
      const l = by.get(name)!;
      expect(l['path'], `${ID}: ${KIND}.${name}'s line names it`).toBe(`${KIND}.${name}`);
      expect(l['module'], `${ID}: ${KIND}.${name} is scene3d's`).toBe('scene3d');
      expect('default' in l, `${ID}: ${KIND}.${name}'s line gives its default: ${show(l)}`).toBe(true);
    }
    expect(by.get('hide_at')!['default'], `${ID}: hide_at's default: ${show(by.get('hide_at'))}`).toBe(0.99);
    expect(by.get('offset')!['unit'], `${ID}: offset's unit: ${show(by.get('offset'))}`).toBe('px');
    expect(JSON.stringify(by.get('fill')!['forms']), `${ID}: fill takes a column, an array the logic writes: ${show(by.get('fill'))}`).toMatch(/\{array: /);
  }, 7_200_000);

  it(`${ID} deep_kinds op: search finds mark.bar@1 with its description`, () => {
    const reply = kinds(build(), { op: 'search', query: KIND });
    const hits = Array.isArray(reply['hits']) ? reply['hits'].filter(isObject) : [];
    const hit = hits.find((h) => h['name'] === KIND);
    expect(hit, `${ID}: a search for ${KIND} finds its entry: ${show(reply)}`).toBeDefined();
    expect(hit!['kind'], `${ID}: ${KIND}'s hit is a registry entry: ${show(hit)}`).toBe('entry');
    const title = String(hit!['title'] ?? '');
    expect(title.length > 0 && title !== KIND, `${ID}: ${KIND} carries a description of its own: ${show(hit)}`).toBe(true);
  }, 7_200_000);
});
