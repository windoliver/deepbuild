import { describe, it } from 'vitest';
import {
  AC3, FALLBACK_CODES, HAIR_ITEMS, HAIR_SIZE, SKIN_ITEMS, SKIN_SIZE, captured, fallbackCounts, failsNaming, hairDoc, insideAt, lum, none,
  readIds, readLinear, requireMetal, runGpu, skinDoc, useDir, useGpu, view3dCall, writeJson,
  type GpuPlanted, type Ids, type JsonObject, type Linear, type Rung, type SkinLobe,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const FRAMES = 3;

function interiorOf(ids: Ids, item: string): [number, number][] {
  const inside: [number, number][] = [];
  for (let y = 0; y < ids.height; y++) for (let x = 0; x < ids.width; x++) if (insideAt(ids, item, x, y, 2)) inside.push([x, y]);
  return inside;
}

function highlightProblems(linear: Linear, ids: Ids, item: string): string[] {
  const inside = interiorOf(ids, item);
  if (inside.length < 10_000) return [`${item}: the card shows only ${inside.length} pixels 2 px inside its silhouette, under the fixture's 10,000`];
  const lums = inside.map(([x, y]) => lum(linear.at(x, y)));
  const floor = [...lums].sort((a, b) => a - b)[Math.floor(lums.length * 0.05)]!;
  let peak = -Infinity; let at: [number, number] = [0, 0];
  for (const [k, l] of lums.entries()) if (l > peak) { peak = l; at = inside[k]!; }
  if (!(peak >= 1.1 * floor && peak > 0)) return [`${item}: the card shows no highlight at the effects-off rung: its peak luminance ${peak.toPrecision(4)} is under 1.1 times its floor ${floor.toPrecision(4)}`];
  const half = floor + (peak - floor) / 2;
  const run = (dx: number, dy: number): number => {
    let n = 0;
    for (let k = 1; ; k++) {
      const x = at[0] + dx * k; const y = at[1] + dy * k;
      if (!insideAt(ids, item, x, y, 2) || lum(linear.at(x, y)) <= half) return n;
      n++;
    }
  };
  const alongX = 1 + run(1, 0) + run(-1, 0); const alongY = 1 + run(0, 1) + run(0, -1);
  console.log(`${AC3}: ${item}'s highlight at the effects-off rung peaks at (${at[0]}, ${at[1]}), ${peak.toPrecision(4)} over a floor of ${floor.toPrecision(4)}, and runs ${alongX} px along uv0's u (x) and ${alongY} px along v (y) above half`);
  const ratio = Math.max(alongX, alongY) / Math.min(alongX, alongY);
  return ratio >= 2 ? [] : [`${item}: the highlight at the effects-off rung is not anisotropic: it runs ${alongX} px along uv0's u and ${alongY} px along v above half its height, ${ratio.toFixed(2)} times, under 2`];
}

function changedProblems(off: Linear, on: Linear, ids: Ids, item: string): string[] {
  const inside = interiorOf(ids, item);
  const peak = inside.reduce((m, [x, y]) => Math.max(m, lum(off.at(x, y))), 0);
  const changed = inside.filter(([x, y]) => Math.abs(lum(off.at(x, y)) - lum(on.at(x, y))) > 0.005 * peak).length;
  console.log(`${AC3}: ${changed} of ${inside.length} of ${item}'s pixels change between the base rung and the effects-off rung`);
  return changed >= 0.01 * inside.length ? [] : [`${item}: the card draws the same with the ladder's effects on and off (${changed} of ${inside.length} pixels differ by over 0.5% of its peak), so its fiber lobe isn't what the effects-off rung turns off`];
}

describe(`${AC3} subsurface and hair fall back with the ladder's effects off`, () => {
  it(`${AC3} at the effects-off rung the subsurface parts draw byte for byte as wrap translucency in the subsurface's color, and the hair card draws an anisotropic highlight in place of its fiber lobe`, () => {
    requireMetal();
    const out = dir();
    const skin = (lobe: SkinLobe): JsonObject => view3dCall({ doc: writeJson(out, `skin-${lobe}`, skinDoc(lobe)), size: SKIN_SIZE, rung: 'effects_off', frames: 1, captured: true });
    const hairPath = writeJson(out, 'hair-cards', hairDoc());
    const hair = (rung: Rung): JsonObject => view3dCall({ doc: hairPath, size: HAIR_SIZE, rung, frames: 1, captured: true });
    const replies = runGpu(bin(), out, [skin('subsurface'), skin('wrap'), skin('none'), hair('effects_off'), hair('base')]);
    const [sss, wrap, plain] = (['subsurface', 'wrap', 'none'] as const).map((lobe, i) => captured(replies[i]!, `skin-${lobe} at the effects-off rung`));
    const failures: string[] = [];

    console.log(`${AC3}: at the effects-off rung, final and linear SHA-256: subsurface ${sss!.final} ${sss!.linear}; wrap ${wrap!.final} ${wrap!.linear}; neither lobe ${plain!.final} ${plain!.linear}`);
    if (wrap!.linear === plain!.linear) failures.push(`the fixture: wrap translucency changes nothing on ${SKIN_ITEMS.join(' and ')}, so the frames can't tell a wrap fallback from none`);
    if (sss!.final !== wrap!.final || sss!.linear !== wrap!.linear) {
      const like = sss!.linear === plain!.linear ? ', and it equals the frame with neither lobe' : '';
      failures.push(`${SKIN_ITEMS.join(' and ')}: with subsurface at the effects-off rung the frame isn't the one with wrap translucency in the subsurface's color (final ${sss!.final} vs ${wrap!.final}, linear ${sss!.linear} vs ${wrap!.linear})${like}`);
    }

    const off = captured(replies[3]!, 'hair-cards at the effects-off rung');
    const on = captured(replies[4]!, 'hair-cards at the base rung');
    const ids = readIds(out, off, 'hair-cards at the effects-off rung: ids');
    const offLinear = readLinear(out, off.linear, HAIR_SIZE, 'hair-cards at the effects-off rung: linear');
    const onLinear = readLinear(out, on.linear, HAIR_SIZE, 'hair-cards at the base rung: linear');
    failures.push(...highlightProblems(offLinear, ids, 'fringe'), ...changedProblems(offLinear, onLinear, ids, 'fringe'));

    none(failures, 'the wrap and anisotropic fallbacks at the effects-off rung');
  }, 3_600_000);

  it(`${AC3} at the effects-off rung each subsurface item and each hair item is reported once by item across a call's ${FRAMES} frames and never with effects on; the planted fallback_reported_every_frame fails naming every item`, () => {
    requireMetal();
    const out = dir();
    const skinPath = writeJson(out, 'skin-subsurface', skinDoc('subsurface'));
    const hairPath = writeJson(out, 'hair-cards', hairDoc());
    const call = (doc: string, size: [number, number], rung: Rung): JsonObject => view3dCall({ doc, size, rung, frames: FRAMES, captured: false });
    const off = [call(skinPath, SKIN_SIZE, 'effects_off'), call(hairPath, HAIR_SIZE, 'effects_off')];
    const on = [call(skinPath, SKIN_SIZE, 'base'), call(hairPath, HAIR_SIZE, 'base')];
    const expected = [{ name: 'skin', subsurface: SKIN_ITEMS, hair: [] }, { name: 'hair cards', subsurface: [], hair: HAIR_ITEMS }] as const;

    const problems = (replies: JsonObject[], rung: Rung): string[] => {
      const found: string[] = [];
      for (const [i, reply] of replies.entries()) {
        const want = expected[i]!;
        const { frames, counts } = fallbackCounts(reply, `${want.name} at the ${rung} rung`);
        if (frames !== FRAMES) found.push(`${want.name} at the ${rung} rung: the reply holds ${frames} frame rows, not ${FRAMES}`);
        for (const lobe of ['subsurface', 'hair'] as const) {
          const code = FALLBACK_CODES[lobe];
          const byItem = counts.get(code)!;
          const items: readonly string[] = rung === 'effects_off' ? want[lobe] : [];
          console.log(`${AC3}: ${want.name} at the ${rung} rung reports ${code} ${JSON.stringify(Object.fromEntries(byItem))} across ${frames} frames`);
          for (const item of items) if (byItem.get(item) !== 1) found.push(`${item}: ${code} reported ${byItem.get(item) ?? 0} times across ${want.name}'s ${frames} frames at the ${rung} rung, not once`);
          for (const [item, n] of byItem) if (!items.includes(item)) found.push(`${item}: ${code} reported ${n} times in ${want.name} at the ${rung} rung, where ${rung === 'effects_off' ? `${item} has no ${lobe} lobe` : 'nothing falls back'}`);
        }
      }
      return found;
    };

    const replies = runGpu(bin(), out, [...off, ...on]);
    none([...problems(replies.slice(0, 2), 'effects_off'), ...problems(replies.slice(2), 'base')], 'the fallback reports');

    const planted: GpuPlanted = 'fallback_reported_every_frame';
    const twin = runGpu(bin(), out, off, planted);
    failsNaming(problems(twin, 'effects_off'), [...SKIN_ITEMS, ...HAIR_ITEMS], `--planted ${planted}`);
  }, 3_600_000);
});
