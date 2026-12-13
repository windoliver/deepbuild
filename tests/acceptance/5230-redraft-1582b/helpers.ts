import type { Provider } from '../65/fixtures/providers.ts';
import { phoneOf } from '../65/redraft-1579/helpers.ts';
import { newOnce, paramsHash, sigOver, type Phone, type Signature } from '../65/redraft-1579/fixtures/phone.ts';
import { CHECK, MINUTE, Mcp, ofKind, paseoAgent, rpc, turnStarts, waitFor, type Line, type World } from '../65-redraft-1582b/helpers.ts';

export interface RaisedTask { task: string; asked: Promise<Line>; phone: Phone; relay: Provider }

export async function raiseUnblockTask(w: World): Promise<RaisedTask> {
  const phone = await phoneOf(w);
  const agent = paseoAgent(w.repo);
  await turnStarts(w, agent);
  const mcp = await Mcp.start(w, agent);
  const asked = mcp.call('deep_ask', {
    kind: 'unblock', question: 'Create done.txt in the repo, then say you did it', options: null, recommended: null,
    steps: ['Create done.txt at the repo\'s root'], where: 'your terminal', why: 'the release waits on it', check: CHECK, thread: null, subject: null,
  });
  asked.catch(() => undefined);
  const raised = await waitFor(async () => (await ofKind(w, 'ask.created')).find((e) => e.data.kind === 'unblock'), 30_000, 'the unblock ask deep_ask raised') // deadline: the agent's ask reaches the record in seconds
    .catch((e: Error) => { throw Error(`BLOCKED: ${e.message}`); });
  const task = `ask:${raised.id}`;
  const relay = w.providers.paseo!;
  await waitFor(() => relay.latest(task), MINUTE, `${task} on the phone`); // deadline: the paseo channel polls its relay each second
  return { task, asked, phone, relay };
}

export async function signedAppAnswer(w: World, hub: string, ask: string, option: string): Promise<Line> {
  if (!w.app.id) throw Error('BLOCKED: the world paired no app device');
  const params = { ask, option };
  const signed = { device: w.app.id, method: 'ask.answer', hub, at: Date.now(), once: newOnce(), params: paramsHash(params) };
  const signature: Signature = { signed, sig: sigOver(signed, w.app.key) };
  return rpc(w, 'ask.answer', { ...params, signature: signature as unknown as Line }, 'app');
}
