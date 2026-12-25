import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC1, CODES, GEO, LEDGER, PARTS, SEED, codeCase, failuresOf, kitReply, moduleOf, names, partOf, useShow, useTemp, type JsonObject } from './helpers.ts';

const show = useShow();
const temp = useTemp();

function evidence(): string {
  const dir = join(temp(), 'evidence');
  mkdirSync(dir, { recursive: true });
  return dir;
}

describe(`${AC1} the kit reads PASS for geo, with a planted fixture that raises each of geo.bad_grid, geo.grid_crs and geo.height_scale`, () => {
  it(`${AC1} the kit over geo alone at seed ${SEED} reads PASS in every part, and its catalog part proves each of ${CODES.join(', ')} by a planted fixture that raises it`, () => {
    const ledger = join(temp(), 'kit-ledger.json');
    copyFileSync(LEDGER, ledger);
    const reply = kitReply(show(), evidence(), { call: 'kit', modules: [GEO], seed: SEED, ledger }, 'the kit over geo');
    expect(reply['seed'], 'the kit ran at the issue\'s seed').toBe(SEED);
    const geo = moduleOf(reply, GEO);
    const problems: string[] = [];
    if (geo.verdict !== 'PASS') problems.push(`geo: the kit's verdict is ${geo.verdict}: ${failuresOf(geo)}`);
    for (const name of PARTS) {
      const part = partOf(geo, name);
      if (!part) problems.push(`geo: the kit ran no ${name} part (parts: ${geo.parts.map((p) => p.part).join(', ')})`);
      else if (part.verdict !== 'PASS') problems.push(`geo: the ${name} part is ${part.verdict}: ${part.failures.slice(0, 4).map((f) => JSON.stringify(f)).join(' ')}`);
    }
    for (const p of geo.parts) if (p.verdict !== 'PASS' && !(PARTS as readonly string[]).includes(p.part)) problems.push(`geo: the ${p.part} part is ${p.verdict}`);
    const catalog = partOf(geo, 'catalog');
    for (const code of CODES) {
      const c = codeCase(catalog, code);
      if (!c) { problems.push(`${code}: the catalog part has no case for it`); continue; }
      if (c.fixture === '') problems.push(`${code}: no planted fixture raises it: its case is ${c.verdict}: ${JSON.stringify(c.raw['failure'] ?? null)}`);
      if (c.verdict !== 'PASS') problems.push(`${code}: its catalog case is ${c.verdict}: ${JSON.stringify(c.raw['failure'] ?? null)}`);
      const raised = Array.isArray(c.raw['raised_codes']) ? c.raw['raised_codes'] : [];
      if (!raised.includes(code)) problems.push(`${code}: its fixture ${c.fixture || '(none)'} raised ${JSON.stringify(raised)}, not ${code}`);
    }
    expect(problems, 'geo passes its kit and each of the three codes has a planted fixture that raises it').toEqual([]);
    // deadline: a kit run over one module in a debug build; this only turns a hung run into a failure
  }, 3_600_000);

  for (const code of CODES) {
    it(`${AC1} with the planted fixture that raises ${code} taken out, the kit's catalog part over geo fails, naming ${code}`, () => {
      const bin = show();
      const whole = moduleOf(kitReply(bin, evidence(), { call: 'kit', modules: [GEO], parts: ['catalog'], seed: SEED }, 'the catalog part over geo'), GEO);
      const before = partOf(whole, 'catalog');
      expect(before, `the kit runs geo's catalog part (parts: ${whole.parts.map((p) => p.part).join(', ')})`).toBeDefined();
      const proving = codeCase(before, code);
      expect(proving, `the catalog part has a case for ${code}`).toBeDefined();
      expect(proving!.fixture, `a planted fixture proves ${code} before it is taken out: its case is ${proving!.verdict}: ${JSON.stringify(proving!.raw['failure'] ?? null)}`).not.toBe('');
      expect(proving!.verdict, `${code}'s case passes before its fixture is taken out: ${JSON.stringify(proving!.raw['failure'] ?? null)}`).toBe('PASS');
      const taken = proving!.fixture;

      const kept = new Set(before!.cases.map((c) => c.fixture).filter((f) => f !== '' && f !== taken));
      const twins: JsonObject = {};
      for (const name of kept) twins[name] = {};
      if (kept.size === 0) twins[`parity/${GEO}/none-kept.board`] = {};

      const without = moduleOf(kitReply(bin, evidence(), { call: 'kit', modules: [GEO], parts: ['catalog'], seed: SEED, twins }, `the catalog part over geo without ${taken}`), GEO);
      const after = partOf(without, 'catalog');
      expect(after, 'the kit still runs geo\'s catalog part').toBeDefined();
      expect(after!.cases.some((c) => c.fixture === taken && c.case.startsWith('listed:')), `${taken} was taken out of the run`).toBe(false);
      expect(after!.verdict, `the catalog part fails without ${taken}: ${failuresOf(without)}`).toBe('FAIL');
      expect(without.verdict, 'geo fails its kit without it').toBe('FAIL');
      const failures = [...after!.failures, ...without.failures];
      expect(failures.filter((f) => names(f, code)).length, `the catalog part's failures name ${code}: ${failures.map((f) => JSON.stringify(f)).join(' ')}`).toBeGreaterThan(0);
      const c = codeCase(after, code);
      expect(c?.verdict, `${code}'s catalog case fails without ${taken}: ${JSON.stringify(c?.raw ?? null)}`).toBe('FAIL');
      const others = CODES.filter((o) => o !== code && codeCase(before, o)?.fixture !== taken).map((o) => [o, codeCase(after, o)?.verdict] as const).filter(([, v]) => v !== 'PASS');
      expect(others, `taking out ${taken} fails only the codes it proves`).toEqual([]);
      // deadline: two catalog-part runs over one module in a debug build; this only turns a hung run into a failure
    }, 3_600_000);
  }
});
