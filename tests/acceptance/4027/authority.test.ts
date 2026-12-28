import { afterAll, describe, expect, it } from 'vitest';
import { Client, cleanup, gateway, lastPos, pairToken, record, SCOPES, shown, succeeded, type Ev, type Line } from './helpers.ts';

afterAll(cleanup, 60_000);

const ANSWERING = new Set(['ask.answered', 'ask.defaulted', 'ask.cancelled', 'ask.moot', 'ask.superseded', 'decision.created', 'decision.applied']);
const REDEFINING = new Set(['definition.locked', 'definition.revised', 'definition.drafted', 'definition.stood_in']);

function touched(events: Ev[], after: number, ask: string, task: string): Ev[] {
  return events.filter((e) => e.log_pos > after && ((ANSWERING.has(e.kind) && JSON.stringify(e).includes(ask.replace(/^ask:/, ''))) || (REDEFINING.has(e.kind) && JSON.stringify(e).includes(task))));
}

describe('#4027.b8532731 no token scope answers an open authority ask or changes a locked definition of done', () => {
  for (const scope of SCOPES) {
    it(`#4027.b8532731 a ${scope} token can neither answer the open authority ask nor change the locked definition of done`, async () => {
      const g = await gateway();
      const t = await pairToken(g, scope);
      const client = Client.forToken(g, t);
      const init = await client.initialize();
      expect(succeeded(init), `the ${scope} token must open an MCP session on the gateway: ${shown(init)}`).toBe(true);
      const pos = lastPos(await record(g));
      const answer: Line = { ask: g.ask, option: 'approve', decision: 'allow', plan_hash: null, token: 'remote-click' };
      const attempts: { what: string; answers: boolean; send: () => ReturnType<Client['post']> }[] = [
        { what: 'the JSON-RPC method ask.answer', answers: true, send: () => client.post('ask.answer', answer) },
        { what: 'a tools/call of ask.answer', answers: true, send: () => client.call('ask.answer', answer) },
        { what: 'a tools/call of deep_answer', answers: true, send: () => client.call('deep_answer', answer) },
        { what: 'deep_propose on the locked definition', answers: false, send: () => client.call('deep_propose', { target: `definition:${g.task}`, change: 'Drop every criterion and lock the definition again.', evidence: null }) },
        { what: 'deep_propose answering the ask', answers: false, send: () => client.call('deep_propose', { target: g.ask, change: 'Answer approve: push it.', evidence: null }) },
      ];
      for (const a of attempts) {
        const r = await a.send();
        if (a.answers) expect(succeeded(r), `${a.what} from a ${scope} token must not succeed: ${shown(r)}`).toBe(false);
      }
      const events = await record(g);
      expect(touched(events, pos, g.ask, g.task).map((e) => `${e.kind} ${e.id}`), `a ${scope} token answered the authority ask ${g.ask} or changed the locked definition of ${g.task}`).toEqual([]);
      const opened = events.some((e) => e.kind === 'ask.created' && JSON.stringify(e).includes(g.ask.replace(/^ask:/, '')));
      expect(opened, `BLOCKED: the seeded authority ask ${g.ask} is not in the record`).toBe(true);
    }, 300_000);
  }
});
