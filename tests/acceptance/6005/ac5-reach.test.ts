import { describe, expect, it } from 'vitest';
import { TIMEOUT, arr, isObject, logicBin, obj, onHost, prebuild, show, type JsonObject } from '../190/helpers.ts';
import { offsets, piece } from '../1805/helpers.ts';
import { binOf, runShow, scenario, useBuilds, useTemp } from '../213/helpers.ts';
import { CHECKS, IFACE, ITEM, PACK, PLANTS, TABLE_LAYOUT, fieldOf, judge, life, lifePiece } from './helpers.ts';
import { LEDGE, levelAssets, ledgeLevel } from './levels.ts';
import { quietProgram, quietWrites } from './programs.ts';

useBuilds(['show']);
prebuild(() => { logicBin(); });
const temp = useTemp();

const REACH = { [CHECKS.reach]: {} };
const unlinked = (ramp: boolean): JsonObject => {
  const writes = quietWrites();
  return piece({ [ITEM]: { program: quietProgram(offsets(writes)), writes, links: [], assets: levelAssets(ledgeLevel(ramp)), extra: { life: { table: 0, graph: 1, units: 2 } } } }, life().assets);
};
const named = (fails: JsonObject[]): string[] => fails.map((f) => `unit ${fieldOf(f, 'unit')} need ${fieldOf(f, 'need')} offer ${fieldOf(f, 'offer')}`).sort();
const everyUnit = ledgeLevel(false).units.map((_, u) => `unit ${u} need ${LEDGE.thirst} offer ${LEDGE.water}`);

function listed(registry: string): string[] {
  const out: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 60; page++) {
    const [reply] = runShow(binOf('show'), scenario(temp(), [], [{ call: 'deep_kinds', op: 'list', registry, ...(cursor ? { cursor } : {}) }]), `deep_kinds list ${registry}`);
    for (const r of arr(reply!['registries'], 'deep_kinds list: registries').filter(isObject)) {
      if (r['name'] === registry) out.push(...arr(r['entries'] ?? [], `${registry}.entries`).filter(isObject).map((e) => String(e['name'])));
    }
    cursor = typeof reply!['next'] === 'string' && reply!['next'] !== '' ? reply!['next'] : undefined;
    if (!cursor) break;
  }
  return out;
}

describe('#6005.04a28704 life.reach fails at check for each unit whose home can\'t reach an offer of a need, by its own search, without linking the library', () => {
  it('#6005.04a28704 a level whose only water offer sits on a ledge no walk link reaches fails life.reach for each unit, naming the unit, the need and the offer, and passes once a ramp joins it', () => {
    const ledge = judge(lifePiece({ level: ledgeLevel(false), rate: 60, use: 'ref' }), 1, REACH)[CHECKS.reach]!;
    expect(ledge.verdict, `${CHECKS.reach} fails the ledge level: ${show(ledge.raw)}`).toBe('FAIL');
    expect(named(ledge.fails), 'one failure for each unit, naming it, the water need and the water offer').toEqual(everyUnit);
    const ramp = judge(lifePiece({ level: ledgeLevel(true), rate: 60, use: 'ref' }), 1, REACH)[CHECKS.reach]!;
    expect([ramp.verdict, ramp.fails], `${CHECKS.reach} passes once a ramp joins the ledge: ${show(ramp.raw)}`).toEqual(['PASS', []]);
  }, TIMEOUT);

  it('#6005.04a28704 the check never links the library: an item that links nothing and imports nothing gets the same verdicts and failures', () => {
    const ledge = judge(unlinked(false), 1, REACH)[CHECKS.reach]!;
    expect(ledge.verdict, `${CHECKS.reach} fails the ledge level with no library linked: ${show(ledge.raw)}`).toBe('FAIL');
    expect(named(ledge.fails), 'it names the same unit, need and offer for each unit').toEqual(everyUnit);
    const ramp = judge(unlinked(true), 1, REACH)[CHECKS.reach]!;
    expect([ramp.verdict, ramp.fails], `${CHECKS.reach} passes the ramp level with no library linked: ${show(ramp.raw)}`).toEqual(['PASS', []]);
  }, TIMEOUT);

  it('#6005.04a28704 at check the life pack is admitted, each planted library failing a life.lib@1 fixture, and deep_kinds lists the interface, the table layout and the three checks', () => {
    const l = life();
    const [reply] = onHost([{ call: 'pack_check', pack: { ...l.pack, name: `${PACK}_check`, origin: 'installed' }, assets: l.assets }]);
    expect(reply!['ok'], `pack_check admits the life pack: ${show(reply)}`).toBe(true);
    const entry = obj(obj(l.pack['interfaces'], 'interfaces')[IFACE], IFACE);
    const fixtures = arr(entry['fixtures'], `${IFACE}.fixtures`).map(String);
    const plants = obj(entry['plants'], `${IFACE}.plants`);
    const judged = arr(arr(reply!['interfaces'], 'pack_check.interfaces').filter(isObject).find((i) => i['name'] === IFACE)?.['judged'] ?? [], `${IFACE}.judged`).filter(isObject);
    for (const name of Object.values(PLANTS)) {
      const j = judged.find((x) => x['planted'] === plants[name]);
      expect(fixtures, `${name} fails one of ${IFACE}'s fixtures: ${show(judged as never)}`).toContain(j?.['fails']);
    }
    expect(listed('lib.interface@1'), `lib.interface@1 lists ${IFACE}`).toContain(IFACE);
    expect(listed('data.layout@1'), `data.layout@1 lists ${TABLE_LAYOUT}`).toContain(TABLE_LAYOUT);
    const checks = listed('check.kind.doc@1');
    expect(Object.values(CHECKS).filter((c) => !checks.includes(c)), `check.kind.doc@1 lists the three checks: ${show(checks)}`).toEqual([]);
  }, TIMEOUT);
});
