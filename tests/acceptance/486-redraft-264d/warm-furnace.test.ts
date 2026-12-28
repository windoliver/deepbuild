import { describe, expect, it } from 'vitest';
import {
  AC6, FURNACE_SKY, ball, constant, createdRow, draw, inputAt, inside, liveCall, liveOf, luminance, madeFor, material, materialOp, none, ortho,
  payload, plate, requireMetal, runGpu, sessionDoc, showToggle, shown, sun, useDir, useGpu, writeJson, type Drawn, type JsonObject, type RunOn, type Size,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();

const TURN_ON = 3;
const LACQUER_SIZE: Size = [320, 320];
const LACQUER: JsonObject = {
  base_color: [0.6, 0.3, 0.2, 1], metallic: 0, roughness: 0.5, coat: 0.5, coat_roughness: 0.1,
  sheen: { weight: 0.5, color: [1, 1, 1, 1], roughness: 0.5 }, specular_color: [0.9, 0.9, 1], anisotropy: { strength: 0.5, rotation: 0 },
  translucency: { kind: 'thin', amount: 0.5 }, transmission: 0.5, subsurface: { weight: 0.5 }, iridescence: { weight: 0.5, thickness: 400 },
  diffuse_roughness: 0.5,
};
const LOBE_OUTPUTS: Record<string, number | number[]> = {
  coat: 1, coat_roughness: 0.2, coat_normal: [0, 0, 1], sheen: 1, sheen_color: [1, 0.9, 0.8], sheen_roughness: 0.4, specular_level: 0.5,
  specular_color: [1, 0.95, 0.9], anisotropy: [0.5, 30], translucency: 0.5, transmission: 0.5, subsurface: 0.5, iridescence_thickness: 300,
  diffuse_roughness: 0.5,
};
function lacquerDoc(): JsonObject {
  const steps = Object.fromEntries(Object.entries(LOBE_OUTPUTS).map(([output, value]) => [output, constant(value)]));
  const outputs = Object.fromEntries(Object.keys(LOBE_OUTPUTS).map((output) => [output, output]));
  return sessionDoc('lacquer', LACQUER_SIZE, {
    cam: ortho(1.5), sky: FURNACE_SKY, sun: sun(3, [-35, 20, 0]),
    lacquer_op: materialOp('#486 AC6: every lobe output the issue lists, each a constant.', steps, outputs),
    lacquer: material(LACQUER, 'lacquer_op'),
    lacquer_plate: plate(1, 'lacquer'),
  }, { controls: { show: showToggle('lacquer_plate') } });
}

const FURNACE_SIZE: Size = [640, 320];
const WHITE: JsonObject = { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0.5 };
interface Lobe { lobe: string; output: number | number[]; half: JsonObject; full: JsonObject }
const LOBES: Lobe[] = [
  { lobe: 'coat', output: 1, half: { coat: 0.5 }, full: { coat: 1 } },
  { lobe: 'sheen', output: 1, half: { sheen: { weight: 0.5, color: [1, 1, 1, 1] } }, full: { sheen: { weight: 1, color: [1, 1, 1, 1] } } },
  { lobe: 'anisotropy', output: [1, 0], half: { anisotropy: { strength: 0.5, rotation: 0 } }, full: { anisotropy: { strength: 1, rotation: 0 } } },
  { lobe: 'translucency', output: 1, half: { translucency: { kind: 'thin', amount: 0.5 } }, full: { translucency: { kind: 'thin', amount: 1 } } },
  { lobe: 'transmission', output: 1, half: { transmission: 0.5 }, full: { transmission: 1 } },
  { lobe: 'subsurface', output: 1, half: { subsurface: { weight: 0.5 } }, full: { subsurface: { weight: 1 } } },
  { lobe: 'specular_level', output: 1, half: { specular_level: 0.5 }, full: { specular_level: 1 } },
  { lobe: 'diffuse_roughness', output: 1, half: { diffuse_roughness: 0.5 }, full: { diffuse_roughness: 1 } },
];
function furnaceDoc(byOutputs: boolean): JsonObject {
  const items: Record<string, JsonObject> = { cam: ortho(2), sky: FURNACE_SKY };
  LOBES.forEach((l, k) => {
    if (byOutputs) items[`op_${l.lobe}`] = materialOp(`#486 AC6: ${l.lobe} at full strength from its output.`, { x: constant(l.output) }, { [l.lobe]: 'x' });
    items[`white_${l.lobe}`] = material({ ...WHITE, ...(byOutputs ? l.half : l.full) }, byOutputs ? `op_${l.lobe}` : undefined);
    items[`ball_${l.lobe}`] = ball(0.2, [-0.75 + 0.5 * (k % 4), k < 4 ? 0.25 : -0.25, 0], `white_${l.lobe}`);
  });
  return sessionDoc(byOutputs ? 'furnace-outputs' : 'furnace-fields', FURNACE_SIZE, items);
}
function backgroundOffOne(d: Drawn): string[] {
  let worst = 0; let at = '';
  for (let y = 0; y < d.size[1]; y += 4) for (let x = 0; x < d.size[0]; x += 4) {
    if (d.part(x, y) !== null) continue;
    for (const v of d.linear(x, y)) if (Math.abs(v - 1) > worst) { worst = Math.abs(v - 1); at = `(${x}, ${y})`; }
  }
  return worst > 0.01 ? [`${d.name}: the furnace's background isn't radiance 1 within 1% (${(worst * 100).toFixed(2)}% off at ${at})`] : [];
}
function brighterThanOne(d: Drawn, part: string): string[] {
  let worst = 0; let at = '';
  for (let y = 0; y < d.size[1]; y++) for (let x = 0; x < d.size[0]; x++) {
    if (d.part(x, y) !== part) continue;
    const v = Math.max(...d.linear(x, y));
    if (v > worst) { worst = v; at = `(${x}, ${y})`; }
  }
  return worst > 1.01 ? [`${d.name}: ${part} reflects more than it receives, ${worst.toFixed(4)} at ${at}`] : [];
}

describe(`${AC6} lobe outputs compile at check and keep the white furnace at or under 1`, () => {
  it(`${AC6} a material whose operator writes lobe outputs compiles its set at check: turning it on at frame ${TURN_ON} creates no pipeline, counted on the noop lane`, () => {
    const out = dir();
    const doc = writeJson(out, 'lacquer', payload(lacquerDoc()));
    const play = (on: RunOn) => liveOf(runGpu(bin(), out, [liveCall(6, 'lacquer', doc, LACQUER_SIZE, [inputAt(TURN_ON, 'lacquer', 'show', true)])], on)[0]!, `the lacquer on the noop lane${on.planted ? ` under ${on.planted}` : ''}`);
    const live = play({ lane: 'noop' });
    const row = live.sessions.find((s) => s['session'] === 'lacquer');
    expect(row?.['state'], `the lacquer's session is admitted: ${shown(row)}`).toBe('live');
    expect(live.views.some((v) => v.frame === TURN_ON && v.drawn), `frame ${TURN_ON}, where the lacquer turns on, is drawn`).toBe(true);
    const unwarmed = play({ lane: 'noop', planted: 'warms_in_use_at_t0' });
    expect(unwarmed.views.some((v) => v.frame === TURN_ON && v.created.some((c) => madeFor(c, 'lacquer_plate'))), `the fixture holds only if a warm-up that skips the hidden plate makes its pipelines at frame ${TURN_ON}`).toBe(true);
    none([
      ...live.views.filter((v) => v.frame === TURN_ON).flatMap((v) => v.created.map((c) => createdRow(v.frame, c))),
      ...live.views.filter((v) => v.frame !== TURN_ON).flatMap((v) => v.created.filter((c) => madeFor(c, 'lacquer_plate')).map((c) => createdRow(v.frame, c))),
    ], `pipelines created at frame ${TURN_ON}, or for the lacquer plate in any frame`);
  }, 3_600_000);

  it(`${AC6} in a white furnace, every lobe at full strength from an output of value 1 stays at or under 1 within 1%, and reads as the same lobe at full strength from its field`, () => {
    requireMetal();
    const out = dir();
    const [outputs, fields] = draw(bin(), out, [{ name: 'furnace-outputs', doc: furnaceDoc(true) }, { name: 'furnace-fields', doc: furnaceDoc(false) }]) as [Drawn, Drawn];
    const failures = [...backgroundOffOne(outputs), ...backgroundOffOne(fields)];
    for (const { lobe } of LOBES) {
      const part = `ball_${lobe}`;
      failures.push(...brighterThanOne(outputs, part), ...brighterThanOne(fields, part));
      let n = 0; let byOutput = 0; let byField = 0;
      for (let y = 0; y < FURNACE_SIZE[1]; y++) for (let x = 0; x < FURNACE_SIZE[0]; x++) {
        if (!inside(outputs, part, x, y, 2) || !inside(fields, part, x, y, 2)) continue;
        n++; byOutput += luminance(outputs.linear(x, y)); byField += luminance(fields.linear(x, y));
      }
      byOutput /= n; byField /= n;
      console.log(`${AC6}: ${part}: mean ${byOutput.toFixed(4)} from its output, ${byField.toFixed(4)} from its field, over ${n} pixels`);
      if (!(Math.abs(byOutput - byField) <= 0.01 * byField)) failures.push(`${part}: reads ${byOutput.toFixed(4)} on average from its output at full strength and ${byField.toFixed(4)} from its field at full strength, more than 1% apart, over ${n} pixels`);
    }
    none(failures, 'the white furnace with every lobe at full strength from outputs and from fields');
  }, 3_600_000);
});
