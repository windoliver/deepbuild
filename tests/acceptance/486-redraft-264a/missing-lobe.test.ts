import { describe, expect, it } from 'vitest';
import {
  AC, STUDIO_LIGHT, TURN_ON, VIEW, f32, failsNaming, firstDrawn, issueNames, issuesOf, leftOfHalf, liveCall, liveOf, material, materialOp, none, plate,
  runNoop, sceneDoc, sessionRow, showAt, showToggle, shown, useDir, useGpu, writeJson, type JsonObject, type Live, type Planted,
} from './helpers.ts';

const ID = AC[3];
const bin = useGpu();
const dir = useDir();

const SHEEN = { color: [1, 0.85, 0.7, 1], roughness: 0.35 };
const VELVET: JsonObject = { base_color: [0.08, 0.05, 0.25, 1], metallic: 0, roughness: 0.7, sheen: { weight: 0.6, ...SHEEN } };
const FELT: JsonObject = { ...VELVET, sheen: { weight: 0, ...SHEEN } };
const MATTE: JsonObject = { base_color: [0.5, 0.5, 0.5, 1], metallic: 0, roughness: 0.5, coat: 0 };
const glaze = (): JsonObject => materialOp('#486 AC3: sheen 0.6 where uv0.u < 0.5, 0 elsewhere.', leftOfHalf(0.6, 0), { sheen: 'w' });
const polish = (): JsonObject => materialOp('#486 AC3: coat roughness 0.2.', { cr: f32(0.2) }, { coat_roughness: 'cr' });

function plateShownAtTurnOn(title: string, mat: string, params: JsonObject, op: string, opItem: JsonObject): JsonObject {
  return sceneDoc(title, { ...STUDIO_LIGHT(), [op]: opItem, [mat]: material(params, op), [`${mat}_plate`]: plate(mat) }, { controls: { show: showToggle(`${mat}_plate`) } });
}
const SESSIONS = [
  { session: 's_velvet', doc: () => plateShownAtTurnOn('velvet', 'velvet', VELVET, 'glaze', glaze()) },
  { session: 's_felt', doc: () => plateShownAtTurnOn('felt', 'felt', FELT, 'glaze', glaze()) },
  { session: 's_matte', doc: () => plateShownAtTurnOn('matte', 'matte', MATTE, 'polish', polish()) },
];
const LACKS = [
  { session: 's_felt', material: 'felt', operator: 'glaze', output: 'sheen' },
  { session: 's_matte', material: 'matte', operator: 'polish', output: 'coat_roughness' },
];
const MATERIAL_OF: Record<string, string> = { velvet_plate: 'velvet', felt_plate: 'felt', matte_plate: 'matte' };

function play(out: string, planted?: Planted): Live {
  const sessions = SESSIONS.map((s) => ({ session: s.session, doc: writeJson(out, s.session, s.doc()), size: VIEW }));
  const call = liveCall(6, sessions, SESSIONS.map((s) => showAt(TURN_ON, s.session, 'show')));
  return liveOf(runNoop(bin(), out, call, planted), 'the three plates on the noop lane');
}
function problems(live: Live): { refusals: string[]; created: string[] } {
  const refusals: string[] = [];
  for (const l of LACKS) {
    const row = sessionRow(live, l.session);
    const named = issuesOf(row).some((i) => i['code'] === 'operator_kind_rule' && issueNames(i, l.output) && issueNames(i, l.operator) && issueNames(i, l.material));
    if (row['state'] !== 'refused') refusals.push(`${l.material}: ${l.operator} writes ${l.output}, a lobe material ${l.material} lacks, and the check admitted it`);
    else if (!named) refusals.push(`${l.material}: refused, but no operator_kind_rule names ${l.output}, ${l.operator} and ${l.material}: ${shown(row['issues'])}`);
  }
  const velvet = sessionRow(live, 's_velvet');
  if (velvet['state'] !== 'live') refusals.push(`velvet: glaze writing sheen on a velvet of sheen weight 0.6 doesn't check: ${shown(velvet)}`);
  else if (!live.views.some((v) => v.session === 's_velvet' && v.frame === TURN_ON && v.drawn)) refusals.push(`velvet: frame ${TURN_ON}, where its plate turns on, isn't drawn`);
  const created: string[] = [];
  for (const s of SESSIONS) {
    const first = firstDrawn(live, s.session);
    for (const v of live.views) {
      if (v.session !== s.session || first === null || v.frame <= first) continue;
      for (const c of v.created) {
        const items = c.items.map((i) => (MATERIAL_OF[i] ? `${i} (material ${MATERIAL_OF[i]})` : i)).join(', ');
        created.push(`${s.session}: frame ${v.frame} created a pipeline for ${items}, feature set ${c.feature_set}, into ${c.target}`);
      }
    }
  }
  return { refusals, created };
}

describe(`${ID} an operator that writes a lobe its material lacks is refused at check`, () => {
  it(`${ID} sheen on a material of sheen weight 0 and coat_roughness on one of coat 0 are refused with operator_kind_rule naming the output, the operator and the material; on a velvet of sheen 0.6 the same operator checks and no pipeline is created after the first frame, on the noop lane; a planted check that turns the lobe on compiles a feature set where the operator first runs and fails, naming the material`, () => {
    const shipped = problems(play(dir()));
    none([...shipped.refusals, ...shipped.created], 'the refusals and the velvet on the noop lane');
    const planted = problems(play(dir(), 'missing_lobe_turned_on'));
    console.log(`${ID}: --planted missing_lobe_turned_on: ${[...planted.refusals, ...planted.created].join('; ').slice(0, 3000)}`);
    failsNaming(planted.created, ['felt'], '--planted missing_lobe_turned_on: a pipeline created after the first frame');
    expect(planted.created.some((c) => c.startsWith(`s_felt: frame ${TURN_ON} `) && c.includes('(material felt)')), `--planted missing_lobe_turned_on compiles felt's feature set at frame ${TURN_ON}, where its plate first runs glaze: ${planted.created.join('; ').slice(0, 1500)}`).toBe(true);
  }, 3_600_000);
});
