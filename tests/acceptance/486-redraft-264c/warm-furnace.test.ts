import { describe, expect, it } from 'vitest';
import {
  AC6, FURNACE_LOBES, FURNACE_SIZE, LACQUER_PART, LACQUER_SIZE, SHOW_CONTROL, TIMEOUT, drawOnMetal, furnaceBackground, furnaceDoc, inputAt, lacquerDoc,
  liveCall, liveReply, lum, none, payload, requireMetal, runGpu, samePartPixels, sessionRow, shown, useDir, useGpu, writeJson, type Drawn, type Live, type Planted,
} from './helpers.ts';

const TURN_ON = 3;
const bin = useGpu();
const dir = useDir();

function playLacquer(out: string, planted?: Planted): Live {
  const doc = writeJson(out, 'lacquer-live', payload(lacquerDoc()));
  const call = liveCall(6, 'lacquer', doc, LACQUER_SIZE, [inputAt(TURN_ON, 'lacquer', SHOW_CONTROL, true)]);
  return liveReply(runGpu(bin(), out, [call], 'noop', planted)[0]!, `the lacquer plate on the noop lane${planted ? ` under --planted ${planted}` : ''}`);
}

describe(`${AC6} lobe outputs compile at check and stay within the white furnace`, () => {
  it(`${AC6} a material whose operator writes lobe outputs compiles its set at check: turning it on at frame 3 creates no pipeline, nor does any frame from the first, on the noop lane`, () => {
    const out = dir();
    const live = playLacquer(out);
    const row = sessionRow(live, 'lacquer');
    expect(row['state'], `the lacquer's operator checks: ${shown(row)}`).toBe('live');
    const first = live.views.find((v) => v.session === 'lacquer' && v.drawn)?.frame;
    expect(first, 'the session draws').toBeDefined();
    expect(live.views.some((v) => v.session === 'lacquer' && v.frame === TURN_ON && v.drawn), `frame ${TURN_ON}, where the lacquer turns on, draws`).toBe(true);
    const created = live.views.filter((v) => v.session === 'lacquer' && v.frame >= first!).flatMap((v) => v.created.map((c) => `frame ${v.frame} created a pipeline for ${c.items.join(', ')}, feature set ${c.feature_set}, into ${c.target}`));
    none(created, 'pipelines created from the first frame on');

    const t0 = playLacquer(out, 'warms_in_use_at_t0');
    const turnedOn = t0.views.filter((v) => v.session === 'lacquer' && v.frame === TURN_ON).flatMap((v) => v.created).filter((c) => c.items.includes(LACQUER_PART));
    expect(turnedOn.length, `a warm-up of only the sets in use at t = 0 creates the lacquer's pipeline at frame ${TURN_ON}, so the toggle turns it on there: ${shown(t0.views.map((v) => ({ frame: v.frame, created: v.created.map((c) => c.items.join(',')) })))}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC6} in a white furnace, every lobe at full strength from outputs of value 1 stays at or under 1 within 1%, drawn as the same lobes at full strength by their fields`, () => {
    requireMetal();
    const out = dir();
    const admitted = liveReply(runGpu(bin(), out, [liveCall(2, 'furnace', writeJson(out, 'furnace-live', payload(furnaceDoc(true))), FURNACE_SIZE, [])], 'noop')[0]!, 'the furnace on the noop lane');
    const row = sessionRow(admitted, 'furnace');
    expect(row['state'], `the furnace's eight operators check: ${shown(row)}`).toBe('live');
    const [outputs, fields] = drawOnMetal(bin(), out, [{ name: 'furnace-outputs', doc: furnaceDoc(true) }, { name: 'furnace-fields', doc: furnaceDoc(false) }]) as [Drawn, Drawn];
    const failures = [...furnaceBackground(outputs), ...furnaceBackground(fields)];
    for (const l of FURNACE_LOBES) {
      const part = `ball_${l.lobe}`;
      const px = samePartPixels(outputs, fields, part, 2);
      if (px.length < 2000) { failures.push(`${part}: only ${px.length} pixels judged (2,000 needed)`); continue; }
      let worst = 0; let at = ''; let sum = 0; let off = 0; let offWorst = 0;
      for (const p of px) {
        const c = outputs.linear.at(p.x, p.y); const f = fields.linear.at(p.x, p.y);
        const v = Math.max(c[0], c[1], c[2]);
        if (v > worst) { worst = v; at = `(${p.x}, ${p.y})`; }
        sum += lum(c);
        const d = Math.max(Math.abs(c[0] - f[0]), Math.abs(c[1] - f[1]), Math.abs(c[2] - f[2]));
        if (d > 0.01) { off++; offWorst = Math.max(offWorst, d); }
      }
      console.log(`${AC6}: ${part}: brightest ${worst.toFixed(4)}, mean luminance ${(sum / px.length).toFixed(4)}, ${off} of ${px.length} pixels more than 0.01 from the field-driven ball`);
      if (worst > 1.01) failures.push(`${part}: reflects more than it receives in the white furnace, ${worst.toFixed(4)} at ${at}`);
      if (sum / px.length < 0.5) failures.push(`${part}: the furnace barely lights it: mean luminance ${(sum / px.length).toFixed(4)}`);
      if (off > 0.001 * px.length) failures.push(`${part}: ${off} of ${px.length} pixels differ from the ball with ${l.lobe} at full strength by its field by more than 0.01 (worst ${offWorst.toFixed(4)})`);
    }
    none(failures, 'the white furnace with every lobe at full strength from outputs');
  }, TIMEOUT);
});
