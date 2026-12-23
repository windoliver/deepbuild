import { DOC, Pool, lockPlay, openHub, playtestSpec, runCheck, type Obj } from '../556/helpers.ts';
import { GATE_NAMES, LINE, OVAL_GATES, OVAL_START, SEED, STUCK, WORLD, driver, gateGoal, vehicleIface } from '../923/fixtures.ts';
import { trackDocument } from '../923/helpers.ts';
import { ROAD, SKIN, road } from './fixtures.ts';
import { expect } from 'vitest';
import { brief, isObject, obj, type JsonObject } from './helpers.ts';

export { LINE, WORLD };
export const LAP_SPAN = 40;

export function loop(): { document: JsonObject; assets: JsonObject; world: JsonObject; items: Record<string, JsonObject> } {
  const { document, assets } = trackDocument({ start: OVAL_START, gates: OVAL_GATES });
  const track = obj(obj(document['worlds'], 'worlds')[WORLD], WORLD);
  const [shapes, bodies] = [obj(track['shapes'], 'shapes'), obj(track['bodies'], 'bodies')];
  const laid: JsonObject = {
    ...track,
    shapes: { ...shapes, ground: { kind: 'mesh', from: { item: ROAD } }, earth: { kind: 'box', half: [100, 0.5, 100] } },
    bodies: { ...bodies, ground: { ...obj(bodies['ground'], 'ground'), pose: { pos: [0, 0, 0] } }, earth: { kind: 'static', shapes: [{ shape: 'earth', contact_material: 'ground' }], pose: { pos: [0, -0.5 - SKIN, 0] } } },
  };
  const items = obj(document['items'], 'items');
  const paved = { [ROAD]: road([{ curve: LINE }]) };
  return { document: { ...document, worlds: { [WORLD]: laid }, items: { ...items, ...paved } }, assets, world: laid, items: { [LINE]: obj(items[LINE], LINE), ...paved } };
}

export async function lapDriven(): Promise<JsonObject[]> {
  const { document, assets } = loop();
  const pool = await Pool.open(1, {});
  const plays: Obj[] = [];
  const hub = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...call } = c;
    const reply = await pool.play({ ...call, document, assets }, String(piece));
    if (isObject(call['bot'] as JsonObject)) plays.push(reply);
    return reply;
  };
  const played = await runCheck(await openHub({ hub } as unknown as Pool), playtestSpec({
    piece: `${Object.values(DOC)[0]!}@1`, bots: [driver({ grip_use: 0.8 })], runs: 1, seed: SEED, span: LAP_SPAN, stuck: STUCK,
    goals: [gateGoal('one_lap', GATE_NAMES, 1, { each: true })], play: await lockPlay(vehicleIface(OVAL_GATES)),
  }));
  expect([played.outcome, played.failures.map((f) => f.message)], 'the driver laps the loop on the road').toEqual(['passed', []]);
  const fired = plays.map((p) => (isObject(p['tracks'] as JsonObject) ? (p['tracks'] as JsonObject)[WORLD] : undefined)).find((t) => Array.isArray(t) && t.length > 0);
  expect(fired, `the play reply carries the inputs the driver fired: ${brief(plays[0] as JsonObject)}`).toBeDefined();
  return fired as JsonObject[];
}
