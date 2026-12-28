import { rpc, type Line, type World } from '../65/helpers.ts';
import { newOnce, paramsHash, sigOver, type Signature } from '../65/redraft-1579/fixtures/phone.ts';

export function signedAppAnswer(w: World, hub: string, ask: string, option: string): Promise<Line> {
  if (!w.app.id) throw Error('BLOCKED: the world paired no app device (world({app: true}))');
  const params = { ask, option };
  const signed = { device: w.app.id, method: 'ask.answer', hub, at: Date.now(), once: newOnce(), params: paramsHash(params) };
  const signature: Signature = { signed, sig: sigOver(signed, w.app.key) };
  return rpc(w, 'ask.answer', { ...params, signature: signature as unknown as Line }, 'app');
}
