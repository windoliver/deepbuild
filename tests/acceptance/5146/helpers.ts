import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { Agent, eventMatching, initialize, makeHome, makeWorktree, startHub, type Ev, type World } from '../26/helpers.ts';

export const UNKNOWN = 'vllm';

const letters = (s: string): string => s.replace(/[^0-9A-Za-z]/g, '');

export const unknownRef = (w: World): string => `session:${letters(w.session.id)}#${UNKNOWN}`;

const PROMPT = 'fix the login page';

export async function typedWorld(): Promise<World> {
  const { tmp, home } = makeHome();
  const wt = makeWorktree(join(tmp, 'work'), {});
  const agent = Agent.start(home, wt.path);
  const session = agent.session(wt.path, 'start');
  const hub = await startHub(home);
  await agent.hook(hub, session, 'SessionStart');
  const prompt_id = randomUUID();
  appendFileSync(session.transcript, `${JSON.stringify({ type: 'user', sessionId: session.id, cwd: wt.path, promptId: prompt_id, message: { role: 'user', content: PROMPT }, turnPosition: { promptIndex: 0, turnIndex: 1 }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`);
  await agent.hook(hub, session, 'UserPromptSubmit', { prompt: PROMPT, prompt_id });
  await agent.hook(hub, session, 'PreToolUse', { prompt_id });
  await initialize(agent);
  return { tmp, home, wt, agent, session, hub };
}

export async function openTaskOf(w: World): Promise<Ev> {
  const prefix = `session:${letters(w.session.id)}#`;
  const opened = await eventMatching(w.hub, (e) => e.kind === 'task.created' && typeof e.data?.task_ref === 'string' && e.data.task_ref.startsWith(prefix), 30_000); // deadline: the typed prompt's task.created lands off the hook's path
  if (!opened) throw Error(`BLOCKED: the typed prompt "${PROMPT}" opened no task for session ${w.session.id}`);
  return opened;
}
