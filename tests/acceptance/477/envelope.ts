import { join } from 'node:path';
import { FULL_SCREEN, SCENE, envelopeCall, envelopeOf, type Envelope } from '../1903/helpers.ts';
import { arr, look, obj, writeJson, type JsonObject } from '../476/helpers.ts';
import { asPayload, everyPassDoc } from './fixtures.ts';
import { runRays, type Planted } from './helpers.ts';

export const SUSTAINED_SECONDS = 60;
export function playEnvelope(bin: string, out: string, seconds: number, warmup: number, planted?: Planted): { envelope: Envelope; scene: JsonObject } {
  const call = envelopeCall({ store: join(out, 'store'), scene: writeJson(out, 'every-pass', asPayload(everyPassDoc(FULL_SCREEN, SUSTAINED_SECONDS))), seconds, warmup });
  const [reply] = runRays(bin, out, [{ ...call, look: look({ tone: 'filmic', exposure: 0, history: true }) }], planted);
  const envelope = envelopeOf(reply!, 'the combined envelope');
  const scene = arr(reply!['fixtures'], 'the envelope: fixtures').map((f) => obj(f, 'a fixture')).find((f) => f['fixture'] === SCENE);
  return { envelope, scene: obj(scene, 'the every-pass scene\'s row') };
}
