import { describe, expect, it } from 'vitest';
import { MATERIAL_CONTROL, MATERIAL_PROBES, NEW_STEPS, PROCEDURAL, assetsOf, checkCall, checked, errorsWith, f, material, opTable, requireGpu, run, shown, stripedTexture, triplanarCopies, useBin, useOut } from './helpers.ts';

const ID = '#4009.250ce72c';
const MATERIAL_FETCH_CAP = 16;
const bin = useBin();
const out = useOut();

describe(`${ID} every new step enters the cost model and a graph past its class's ALU or fetch ceiling is refused before any pipeline`, () => {
  it(`${ID} op_table lists each new step with its weight and fetches, and each one raises check_operator's estimate_ns over the same material without it`, () => {
    requireGpu();
    const dir = out();
    const table = opTable(bin(), dir);
    const rows = NEW_STEPS.map((name) => table.find((e) => e.name === name) ?? { name, weight: NaN, fetches: NaN, public: false });
    expect(rows.filter((e) => !e.public || !Number.isFinite(e.weight) || !Number.isFinite(e.fetches)).map((e) => e.name), 'every new step is a public op_table entry with a weight and fetches').toEqual([]);
    expect(rows.filter((e) => PROCEDURAL.includes(e.name) && !(e.weight > 0)).map((e) => e.name), 'each procedural step carries an ALU weight').toEqual([]);
    expect(rows.find((e) => e.name === 'triplanar_sample@1')!.fetches, 'triplanar_sample counts its fetches').toBeGreaterThan(0);
    const tex = stripedTexture(dir);
    const names = Object.keys(MATERIAL_PROBES);
    const calls = [checkCall(material('control', MATERIAL_CONTROL)), ...names.map((n, i) => checkCall(material(`probe${i}`, MATERIAL_PROBES[n]!, n === 'triplanar_sample@1' ? tex : null), n === 'triplanar_sample@1' ? assetsOf(tex) : {}))];
    const [control, ...probes] = run(bin(), dir, calls).map((r, i) => checked(r, i === 0 ? 'the control' : names[i - 1]!));
    expect(control!.outcome, `the control checks: ${shown(control!.raw)}`).toBe('accepted');
    const flat: string[] = [];
    probes.forEach((p, i) => {
      expect(p.outcome, `${names[i]} checks in a material: ${shown(p.raw)}`).toBe('accepted');
      const e = rows.find((r) => r.name === names[i])!;
      if (e.weight + e.fetches > 0 && !(p.estimate! > control!.estimate!)) flat.push(`${names[i]}: estimate ${p.estimate} against the control's ${control!.estimate}`);
    });
    expect(flat, 'each costed step raises the estimate').toEqual([]);
  }, 3_600_000);

  it(`${ID} triplanar_sample repeated past the figure class's 16 material fetches is refused with operator_limit before any pipeline, while one copy fewer checks and the showpiece class takes it`, () => {
    requireGpu();
    const dir = out();
    const fetches = opTable(bin(), dir).find((e) => e.name === 'triplanar_sample@1')?.fetches ?? 0;
    expect(fetches, 'triplanar_sample counts its fetches').toBeGreaterThan(0);
    const over = Math.floor(MATERIAL_FETCH_CAP / fetches) + 1;
    const tex = stripedTexture(dir);
    const at = (n: number): ReturnType<typeof material> => material(`tri${n}`, triplanarCopies(n), tex);
    const [under, figure, showpiece] = run(bin(), dir, [
      checkCall(at(over - 1), { class: 'figure', ...assetsOf(tex) }),
      checkCall(at(over), { class: 'figure', ...assetsOf(tex) }),
      checkCall(at(over), { class: 'showpiece', ...assetsOf(tex) }),
    ]).map((r, i) => checked(r, ['under the cap', 'over the cap in a figure', 'over the cap in a showpiece'][i]!));
    expect(under!.outcome, `${over - 1} copies, ${(over - 1) * fetches} fetches, check: ${shown(under!.raw)}`).toBe('accepted');
    expect(figure!.outcome, shown(figure!.raw)).toBe('refused');
    expect(errorsWith(figure!, ['operator_limit']).length, `${over * fetches} fetches are refused with operator_limit: ${shown(figure!.raw['issues'])}`).toBeGreaterThan(0);
    expect(figure!.pipeline, 'no pipeline was made for the refused graph').toBe(false);
    expect(showpiece!.outcome, `the showpiece class takes ${over * fetches} fetches: ${shown(showpiece!.raw)}`).toBe('accepted');
  }, 3_600_000);

  it(`${ID} fbm_3d at 8 octaves repeated past its declared ALU cost is refused with cost_understated before any pipeline, while one copy under it checks`, () => {
    requireGpu();
    const dir = out();
    const fbm = (n: number): Record<string, ReturnType<typeof f>> => {
      const s: Record<string, ReturnType<typeof f>> = {};
      for (let i = 0; i < n; i++) s[`n${i}`] = f('fbm_3d@1', { p: 'P', seed: i + 1, octaves: 8 });
      for (let i = 1; i < n; i++) s[`a${i}`] = f('add@1', { a: i === 1 ? 'n0' : `a${i - 1}`, b: `n${i}` });
      return { ...s, base: f('compose@1', { x: n === 1 ? 'n0' : `a${n - 1}`, y: 'px', z: 'px' }) };
    };
    const [one] = run(bin(), dir, [checkCall(material('fbm1', fbm(1)))]).map((r) => checked(r, 'one fbm_3d'));
    expect(one!.outcome, `one fbm_3d checks: ${shown(one!.raw)}`).toBe('accepted');
    const declared = one!.estimate! * 1.2;
    const [ok, many] = run(bin(), dir, [checkCall(material('fbm1', fbm(1), null, declared)), checkCall(material('fbm64', fbm(64), null, declared))]).map((r, i) => checked(r, ['one copy', '64 copies'][i]!));
    expect(ok!.outcome, `one copy within its declared ${declared} ns: ${shown(ok!.raw)}`).toBe('accepted');
    expect(many!.outcome, shown(many!.raw)).toBe('refused');
    expect(errorsWith(many!, ['cost_understated']).length, `64 copies under the same declaration are refused with cost_understated: ${shown(many!.raw['issues'])}`).toBeGreaterThan(0);
    expect(many!.pipeline, 'no pipeline was made for the refused graph').toBe(false);
  }, 3_600_000);
});
