import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import {
  agentWorld, callTool, childEnv, cleanup, CLI, events, NODE, own, pending, REPO, tempDir, word, type Agent, type Line, type Outcome,
} from '../26/helpers.ts';
import { axFlat, probeBin, realWindowAccess, type AxNode } from '../1806/helpers.ts';

const CRITERION = '#1454.67866115';
const MINUTE = 60_000;
const REFERENCE = { width: 1512, height: 982 } as const;
const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

afterAll(cleanup, 30_000);

function builtApp(): string {
  const built = spawnSync('cargo', ['build', '--locked', '-q', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'test-confirm,test-secrets'], {
    cwd: REPO, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, encoding: 'utf8', maxBuffer: 1 << 26,
  });
  if (built.status !== 0) blocked(`cargo build of deep-app with its stand-ins for the OS prompt and the secret store exited ${built.status}: ${(built.stderr ?? built.error?.message ?? '').slice(-2000)}`);
  return join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-app');
}

function ranOnce(command: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: MINUTE });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
    child.on('error', (error) => { stderr += String(error); });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function probe<T>(...args: (string | number)[]): Promise<T> {
  const r = await ranOnce(await probeBin(), args.map(String));
  if (r.code !== 0) blocked(`the accessibility probe's ${String(args[0])} failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as T;
}

async function firstWithin<T>(ms: number, read: () => Promise<T | undefined>): Promise<T | undefined> {
  const by = Date.now() + ms;
  do {
    const got = await read();
    if (got !== undefined) return got;
  } while (Date.now() < by);
  return undefined;
}

class RealApp {
  private log = '';
  private constructor(private readonly child: ChildProcess, private readonly home: string) {
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.log = (this.log + d).slice(-4000); });
  }
  get pid(): number { return this.child.pid!; }
  private get exited(): boolean { return this.child.exitCode !== null || this.child.signalCode !== null; }
  said(): string { return this.log.slice(-600); }

  static async launch(home: string): Promise<RealApp> {
    await realWindowAccess();
    const bin = builtApp();
    const dir = tempDir();
    writeFileSync(join(dir, 'confirm'), 'confirmed\n');
    const env = childEnv(home, { DEEP_APP_TEST_CONFIRM: join(dir, 'confirm'), DEEP_APP_TEST_SECRETS: join(dir, 'secrets.json'), TZ: 'UTC' });
    const child = spawn(bin, [], { cwd: REPO, env, stdio: ['ignore', 'ignore', 'pipe'] });
    own(child.pid);
    const app = new RealApp(child, home);
    const window = await firstWithin(3 * MINUTE, async () => {
      if (app.exited) blocked(`deep-app exited (${String(child.exitCode ?? child.signalCode)}) before it showed a window: ${app.said()}`);
      return (await probe<unknown[]>('windows', app.pid)).length ? true : undefined;
    });
    if (!window) blocked(`deep-app showed no window in 180 s: ${app.said()}`);
    await probe('place', app.pid, REFERENCE.width, REFERENCE.height);
    await probe('front', app.pid);
    return app;
  }

  async nodes(): Promise<AxNode[]> {
    return (await probe<{ tree: AxNode }[]>('tree', this.pid)).flatMap((w) => axFlat(w.tree));
  }

  async card(): Promise<AxNode | undefined> {
    return (await this.nodes()).find((n) => n.identifier === 'question-card');
  }

  async openCardOf(handle: string): Promise<void> {
    const address = `ask/${handle.slice('ask:'.length)}`;
    const opened = await firstWithin(2 * MINUTE, async () => ((await ranOnce(NODE, [CLI, 'open', address], childEnv(this.home))).code === 0 ? true : undefined));
    if (!opened) blocked(`deep open ${address} never reached the app's own socket in 120 s: ${this.said()}`);
    const page = await firstWithin(MINUTE, async () => ((await this.nodes()).some((n) => n.identifier === address) ? true : undefined));
    if (!page) blocked(`the real window never showed the page ${address} in 60 s: ${this.said()}`);
    const armed = await firstWithin(MINUTE, async () => ((await this.card())?.value === 'armed' ? true : undefined));
    if (!armed) blocked(`${handle}'s card never read armed in 60 s (it reads ${JSON.stringify((await this.card())?.value ?? null)}); a card arms only while its window is seen and the screen is unlocked, so another window may cover it`);
  }

  async press(id: string): Promise<void> {
    const pressed = await probe<{ found: boolean; pressed?: boolean }>('press', this.pid, id);
    if (!pressed.found) blocked(`the real window has no ${id} to press`);
    if (!pressed.pressed) blocked(`the press a screen reader sends on ${id} was refused by the accessibility API`);
  }

  async cardOnceAnswered(): Promise<string | null> {
    const answered = await firstWithin(MINUTE, async () => ((await this.card())?.value === 'answered' ? 'answered' : undefined));
    return answered ?? (await this.card())?.value ?? null;
  }
}

async function heardBySession(agent: Agent, handle: string, live: Promise<{ returned?: Outcome; failed?: string }>): Promise<Line> {
  const first = await live;
  if (first.returned && !first.returned.isError && first.returned.value?.status !== 'waiting') return first.returned.value as Line;
  const again = await callTool(agent, 'deep_wait', { ask: handle });
  return again.isError ? { refused: again.value } : again.value as Line;
}

test(`${CRITERION} a card answered in the real app reaches the live session that asked, and the record shows that answer once`, async () => {
  const world = await agentWorld();
  const question = `Which header colour for ${word()}?`;
  const asked = await callTool(world.agent, 'deep_ask', {
    kind: 'taste', question, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }], recommended: 'blue',
  });
  if (asked.isError || typeof asked.value?.ask !== 'string') blocked(`the live session's deep_ask raised no ask: ${JSON.stringify(asked.reply).slice(0, 800)}`);
  const handle = asked.value.ask as string;

  const app = await RealApp.launch(world.home);
  await app.openCardOf(handle);
  const live = pending(callTool(world.agent, 'deep_wait', { ask: handle }));
  await app.press('card-option:green');
  const card = await app.cardOnceAnswered();
  const heard = await heardBySession(world.agent, handle, live);

  const all = await events(world.hub);
  const answers = all.filter((e) => e.kind === 'ask.answered' && e.subject === handle);
  const refusals = all.filter((e) => e.kind === 'answer.refused' && e.subject === handle);
  expect({
    session: { ask: heard.ask ?? null, status: heard.status ?? null, answer: heard.answer ?? null },
    record: { answers: answers.length, option: answers[0]?.data.option ?? null, via: answers[0]?.data.via ?? null, refused: refusals.length },
  }, `${CRITERION} green pressed on ${handle}'s card in the real app (the card then read ${JSON.stringify(card)}) must reach the session that asked through its own deep mcp, and the hub's record must show that answer once, from the card; the session heard ${JSON.stringify(heard).slice(0, 600)}; the record holds ${JSON.stringify([...answers, ...refusals].map((e) => ({ kind: e.kind, data: e.data }))).slice(0, 800)}; the app said: ${app.said()}`).toEqual({
    session: { ask: handle, status: 'answered', answer: 'green' },
    record: { answers: 1, option: 'green', via: 'card', refused: 0 },
  });
}, 15 * MINUTE);
