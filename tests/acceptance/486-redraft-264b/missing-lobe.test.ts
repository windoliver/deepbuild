import { describe, expect, it } from 'vitest';
import {
  AC3, CAMERA, STUDIO_SKY, SUN, errorsOf, f32, firstFrame, hasWord, issueNames, material, materialOperator, plate, playLive, sessionPayload, sessionRow,
  shown, showToggle, useDeepGpu, useTempDir, type JsonObject, type Live, type Planted,
} from './helpers.ts';

const bin = useDeepGpu();
const dir = useTempDir();

const TURN_ON = 3;
const SHEEN = { color: [1, 0.85, 0.7, 1], roughness: 0.35 };
const VELVET: JsonObject = { base_color: [0.08, 0.05, 0.25, 1], metallic: 0, roughness: 0.7, sheen: { weight: 0.6, ...SHEEN } };
const FELT: JsonObject = { ...VELVET, sheen: { weight: 0, ...SHEEN } };
const MATTE: JsonObject = { base_color: [0.5, 0.5, 0.5, 1], metallic: 0, roughness: 0.5, coat: 0 };

const glaze = (): JsonObject => materialOperator('#486 AC3: sheen 0.6 where uv0.u < 0.5, 0 elsewhere.', {
  uv: { op: 'uv0@1', args: {} }, u: { op: 'split@1', args: { x: 'uv', pick: 'x' } }, half: f32(0.5),
  at_left: { op: 'lt@1', args: { a: 'u', b: 'half' } }, on: f32(0.6), off: f32(0), w: { op: 'select@1', args: { f: 'off', t: 'on', cond: 'at_left' } },
}, { sheen: 'w' });
const polish = (): JsonObject => materialOperator('#486 AC3: coat roughness 0.2.', { cr: f32(0.2) }, { coat_roughness: 'cr' });

const PLATES = [
  { session: 's_velvet', material: 'velvet', params: VELVET, operator: 'glaze', item: glaze, part: 'velvet_plate', lacks: null },
  { session: 's_felt', material: 'felt', params: FELT, operator: 'glaze', item: glaze, part: 'felt_plate', lacks: 'sheen' },
  { session: 's_matte', material: 'matte', params: MATTE, operator: 'polish', item: polish, part: 'matte_plate', lacks: 'coat_roughness' },
] as const;
const MATERIAL_OF = new Map<string, string>(PLATES.flatMap((p) => [[p.part, p.material], [p.material, p.material]]));

function playPlates(planted?: Planted): Live {
  const sessions = PLATES.map((p) => ({
    session: p.session,
    payload: sessionPayload(p.session, { cam: CAMERA, sky: STUDIO_SKY, sun: SUN, [p.operator]: p.item(), [p.material]: material(p.params, p.operator), [p.part]: plate(p.material) }, { controls: { show: showToggle(p.part) } }),
  }));
  return playLive(bin(), dir(), 6, sessions, PLATES.map((p) => ({ frame: TURN_ON, session: p.session, control: 'show' })), planted);
}

interface Wrong { materials: string[]; frame: number | null; text: string }
function wrongs(live: Live): Wrong[] {
  const out: Wrong[] = [];
  for (const p of PLATES) {
    const row = sessionRow(live, p.session);
    const lacks = p.lacks;
    if (lacks !== null) {
      const named = errorsOf(row).some((i) => i['code'] === 'operator_kind_rule' && i['severity'] === 'error' && issueNames(i, lacks) && issueNames(i, p.operator) && issueNames(i, p.material));
      if (row['state'] !== 'refused') out.push({ materials: [p.material], frame: null, text: `material ${p.material}: ${p.operator} writes ${lacks}, a lobe ${p.material} lacks, and the check admitted it` });
      else if (!named) out.push({ materials: [p.material], frame: null, text: `material ${p.material}: refused with no operator_kind_rule error naming ${lacks}, ${p.operator} and ${p.material}: ${shown(row['issues'])}` });
    } else if (row['state'] !== 'live') {
      out.push({ materials: [p.material], frame: null, text: `material ${p.material}: ${p.operator} writing ${p.material}'s own sheen lobe doesn't check: ${shown(row)}` });
    } else if (!live.views.some((v) => v.session === p.session && v.frame === TURN_ON && v.drawn)) {
      out.push({ materials: [p.material], frame: TURN_ON, text: `material ${p.material}: frame ${TURN_ON}, where ${p.part} turns on, isn't drawn` });
    }
    const first = firstFrame(live, p.session);
    for (const v of live.views) {
      if (v.session !== p.session || first === null || v.frame <= first) continue;
      for (const c of v.created) {
        const materials = [...new Set(c.items.flatMap((i) => MATERIAL_OF.get(i) ?? []))];
        out.push({ materials, frame: v.frame, text: `${p.session}: frame ${v.frame}, after its first frame ${first}, created a pipeline for ${c.items.join(', ')} (material ${materials.join(', ') || 'none named'}) in feature set ${c.featureSet}` });
      }
    }
  }
  return out;
}

describe(`${AC3} an operator that writes a lobe its material lacks is refused at check`, () => {
  it(`${AC3} sheen on a material of sheen weight 0 and coat_roughness on one of coat 0 are refused with operator_kind_rule naming the output, the operator and the material; on a velvet of sheen 0.6 the same operator checks and no pipeline is created after the first frame, on the noop lane; a planted check that turns the lobe on compiles a feature set where the operator first runs and fails, naming the material`, () => {
    const shipped = wrongs(playPlates());
    expect(shipped.map((w) => w.text), 'the three plates on the noop lane').toEqual([]);
    const planted = wrongs(playPlates('missing_lobe_turned_on'));
    const compiledLate = planted.filter((w) => w.frame === TURN_ON && w.materials.includes('felt') && hasWord(w.text, 'felt') && w.text.includes('created a pipeline'));
    expect(compiledLate.length, `--planted missing_lobe_turned_on compiles a feature set at frame ${TURN_ON}, where felt_plate first runs glaze, and the check names material felt: ${planted.map((w) => w.text).join('; ').slice(0, 3000)}`).toBeGreaterThan(0);
  }, 3_600_000);
});
