import { readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { expect } from 'vitest';
import { waitUntil, World, type Launch } from '../../../tests/acceptance/1332/helpers.ts';

export interface Turn { writes: string; commits?: string; claims?: true }
export const MIN = 60_000;
const THINKS_MS = 20_000;
const DISPATCH = "else if (log.behavior === 'taste') await taste();";
const PLAYS_TURNS = `${DISPATCH}
else if (Array.isArray(log.behavior)) for (const [i, turn] of log.behavior.entries()) {
  await writeFile(\`src/i\${log.issue}.txt\`, \`\${turn.writes}\\n\`);
  if (turn.commits) await bash(\`git add -A && git -c user.name=agent -c user.email=agent@example.invalid -c commit.gpgsign=false commit -q \${turn.commits}\`);
  if (turn.claims) {
    const deep = await mcp();
    await tool(claude ? 'mcp__deep__deep_claim' : 'deep_claim', {}, () => deep.tool('deep_claim', {}));
    deep.close();
  }
  const sentBack = held(await hook('Stop', { stop_hook_active: i > 0, last_assistant_message: 'Done: the change is ready.' }));
  step('stopped', { sentBack });
  if (!sentBack) break;
  await new Promise((thought) => setTimeout(thought, ${THINKS_MS}));
}`;

export async function shopOf(plays: Turn[][][], agentsApp: 'named' | 'none'): Promise<World> {
  const w = await World.open({ issues: plays.map(() => ({})), plan: Object.fromEntries(plays.map((launches, i) => [100 + i, { launches }])) as never });
  if (agentsApp === 'none') {
    const file = join(w.root, 'config.json');
    const config = JSON.parse(readFileSync(file, 'utf8')) as { github: { agents?: unknown } };
    delete config.github.agents;
    writeFileSync(file, JSON.stringify(config));
  }
  for (const agent of ['claude', 'codex']) {
    const program = readFileSync(join(w.bin, agent), 'utf8');
    if (!program.includes(DISPATCH)) throw Error(`BLOCKED: #1332's played agent no longer dispatches at "${DISPATCH}"`);
    writeFileSync(join(w.bin, agent), program.replace(DISPATCH, () => PLAYS_TURNS), { mode: 0o755 });
  }
  return w;
}

export async function startsRun(w: World, scope: string): Promise<void> {
  takesNoBearerOnGit(w);
  await w.approve(await w.run(scope));
}

function takesNoBearerOnGit(w: World): void {
  type Serves = (req: IncomingMessage, res: ServerResponse, ...rest: unknown[]) => Promise<void>;
  const gate = w.forge.gate as unknown as { gitHttp: Serves };
  const serves = gate.gitHttp.bind(gate);
  gate.gitHttp = async (req, res, ...rest) => {
    if (!/^Bearer /i.test(req.headers.authorization ?? '')) return serves(req, res, ...rest);
    res.writeHead(401, { 'content-type': 'text/plain', 'www-authenticate': 'Basic realm="GitHub"' });
    res.end('invalid credentials\n');
  };
}

export async function landed(w: World, issue: number, by: number): Promise<Launch[]> {
  const merged = await waitUntil(() => w.merged(issue), Math.max(1000, by - Date.now()));
  const launches = w.on(issue);
  expect(merged, `#${issue} lands: ${(await w.show()).ran.stdout.slice(0, 3000)}\n${JSON.stringify(launches.map((l) => l.steps.slice(-3))).slice(0, 2000)}`).toBe(true);
  return launches;
}

const pushes = (w: World, launch: Launch) => w.forge.gate.attempts.filter((a) => a.method === 'PUSH' && a.target.startsWith(`refs/heads/${launch.branch} `));
export const pushesOf = (w: World, launch: Launch): { login: string | null; refused: boolean; from: string }[] =>
  pushes(w, launch).map((a) => ({ login: a.login, refused: a.refused, from: a.target.split(' ')[1]!.split('..')[0]! }));
export const pushedAt = (w: World, launch: Launch): number => pushes(w, launch)[0]!.at;
