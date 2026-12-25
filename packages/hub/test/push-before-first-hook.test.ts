import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import type { JsonValue } from '@deepbuild/contracts';
import { ulid, type RecordStore } from '@deepbuild/record';
import type { Supervisor } from '@deepbuild/supervisor';
import type { Core } from '../src/core.js';
import type { Starts } from '../src/starts.js';
import type { HookMeta } from '../src/wire.js';
import { world } from './setup-failure-world.ts';

const [RUN, ASK] = [`run:${ulid(Date.now())}`, `ask:${ulid(Date.now())}`];
const fixture = (kind: string): Record<string, JsonValue> => (JSON.parse(readFileSync(new URL(`../../contracts/fixtures/${kind}@1/01.json`, import.meta.url), 'utf8')) as { data: Record<string, JsonValue> }).data;

it("two pushes of a work run's session go through before its first hook is handled, and the session is named once", async () => {
  const { ports, cwd, close } = await world();
  const core = ports as unknown as { record: RecordStore; supervisor: Supervisor; sessionStarts: Starts; toolGate: Core['toolGate'] };
  const append = (kind: string, subject: string, data: Record<string, JsonValue>): Promise<unknown> => core.record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 1, id: ulid(Date.now()), kind, ts: Date.now(), subject, data });
  try {
    const agent = await core.supervisor.start({ run: RUN, argv: ['/bin/sleep', '600'], cwd, env: {}, inherit: false, own_sandbox: true });
    if (agent.status !== 'started') throw Error(`the agent's process is ${agent.status}`);
    const pid = join(dirname(cwd), 'hub', 'starts', RUN.replace(':', ''), 'pid');
    mkdirSync(dirname(pid), { recursive: true });
    writeFileSync(pid, String(agent.pid));
    await append('work.run', ASK, { ...fixture('work.run'), ask: ASK });
    await append('start.started', RUN, { ...fixture('start.started'), run: RUN, ask: ASK });
    await core.sessionStarts.open();

    const meta = { id: ulid(Date.now()), agent: 'claude-code', event: 'PreToolUse', session: 'first-push', cwd, transcript: '', pid: agent.pid, ppid: agent.pid, matched: ['push-needs-ask'] } as HookMeta;
    const push = () => core.toolGate(meta, { label: 'git push origin HEAD', classes: [], named: [{ rule: 'push-needs-ask', effect: 'push' }] });
    expect(await Promise.all([push(), push()])).toEqual([{}, {}]);
    expect(await core.record.raw(`SELECT subject, json_extract(data, '$.session') AS session FROM events WHERE kind = 'start.session'`)).toEqual([{ subject: RUN, session: 'first-push' }]);
  } finally {
    await core.supervisor.cleanup(RUN).catch(() => undefined);
    await close();
  }
});
