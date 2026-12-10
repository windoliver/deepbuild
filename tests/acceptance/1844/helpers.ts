import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { REPO, run, setAddress, tempDir } from '../16/helpers.ts';
import { blocked, CHOICE, MINUTE, SECOND, world, type AskSpec, type Line, type World } from '../1806/helpers.ts';

export {
  answersTo, App, askAt, axFlat, axTexts, blocked, cleanup, eventsOf, finishWorld, inboxRows, inconclusive, MINUTE, quote, realWindowAccess, SECOND, sha256, sleep, world,
  type Ask, type AxNode, type World,
} from '../1806/helpers.ts';

export const SUITE = new URL('.', import.meta.url).pathname;

export const ID = {
  refused: '#1844.9469992e',
  undo: '#1844.f596c612',
  shown: '#1844.9a1336bf',
} as const;

export const PLANT = {
  keepsAnswered: 'refused-keeps-answered',
  undoPresentsClosed: 'undo-presents-closed-ask',
} as const;

export const TWO_CHOICES: AskSpec[] = [
  { key: 'store', title: 'Release notes', question: 'Which store keeps the release notes?', ...CHOICE, due: 2 * 86_400_000 },
  { key: 'index', title: 'Search index', question: 'Which store keeps the search index?', ...CHOICE, due: 2 * 86_400_000 },
];

export const HUB_CLOCK_BEHIND_MS = 11 * MINUTE;

export async function worldWhoseHubRefusesTheAppsAnswers(): Promise<World> {
  return world(TWO_CHOICES, { hubClock: Date.now() - HUB_CLOCK_BEHIND_MS });
}

export interface HeldAnswer { asked: number | null; replied: number | null; reply: Line | null; close(): Promise<void> }

function eachLine(socket: net.Socket, take: (line: string) => void): void {
  let buffer = '';
  socket.on('data', (d: Buffer) => {
    buffer += d.toString('utf8');
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      take(line);
    }
  });
}
const parsed = (line: string): Line | null => { try { return JSON.parse(line) as Line; } catch { return null; } };

export function holdTheAnswerOnItsWay(w: World, holdMs: number): Promise<HeldAnswer> {
  const path = join(tempDir(), 'hub.sock');
  const sockets = new Set<net.Socket>();
  const held: HeldAnswer = { asked: null, replied: null, reply: null, close: () => new Promise((resolve) => { for (const s of sockets) s.destroy(); server.close(() => resolve()); }) };
  const server = net.createServer((client) => {
    const upstream = net.connect(w.hub.socket);
    sockets.add(client); sockets.add(upstream);
    let answerId: unknown;
    eachLine(client, (line) => {
      const message = parsed(line);
      if (held.asked === null && message?.method === 'ask.answer') {
        held.asked = Date.now();
        answerId = message.id;
        setTimeout(() => upstream.write(`${line}\n`), holdMs);
        return;
      }
      upstream.write(`${line}\n`);
    });
    eachLine(upstream, (line) => {
      const message = parsed(line);
      if (answerId !== undefined && message?.id === answerId && held.replied === null) {
        held.replied = Date.now();
        held.reply = message;
      }
      client.write(`${line}\n`);
    });
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
    client.on('close', () => upstream.end());
    upstream.on('close', () => client.end());
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(path, () => { setAddress(w.home, `unix:${path}`); resolve(held); });
  });
}

export async function hubsRefusal(held: HeldAnswer, ask: { handle: string }, ms = 60 * SECOND): Promise<string> {
  const by = Date.now() + ms;
  while (held.replied === null && Date.now() < by) await new Promise((r) => setTimeout(r, 100));
  if (held.asked === null) blocked(`the app sent no ask.answer for ${ask.handle} in ${ms / 1000} s after the press`);
  if (held.replied === null) blocked(`the hub gave no reply to ${ask.handle}'s ask.answer in ${ms / 1000} s`);
  const error = held.reply?.error as Line | undefined;
  if (!error) blocked(`the hub took ${ask.handle}'s answer (${JSON.stringify(held.reply?.result ?? null).slice(0, 200)}), so nothing here refused it`);
  return String(error!.message ?? '');
}

export const reasonOf = (refusal: string, handle: string): string => {
  const said = refusal.replace(/\s+/g, ' ').trim().replace(new RegExp(`^${handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} stays open: `), '');
  const end = said.search(/\)\. |\. /);
  return end < 0 ? said : said.slice(0, said[end] === ')' ? end + 1 : end);
};

export interface Sample { at: number; prev: number; card: string | null; cardTexts: string[]; pageTexts: string[] }

const BIN = join(tmpdir(), `da1844-bin-${userInfo().uid}-${createHash('sha256').update(REPO).digest('hex').slice(0, 8)}`);
let compiled: Promise<string> | undefined;
export function watchBin(): Promise<string> {
  compiled ??= (async () => {
    if (process.platform !== 'darwin') blocked(`the app draws on macOS only; this is ${process.platform}`);
    mkdirSync(BIN, { recursive: true });
    const source = join(SUITE, 'watch.swift');
    const out = join(BIN, `watch-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 12)}`);
    if (!existsSync(out)) {
      const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out], { timeoutMs: 10 * MINUTE });
      if (r.code !== 0) blocked(`watch.swift didn't compile: ${r.stderr.slice(-400)}`);
    }
    return out;
  })();
  return compiled;
}

export async function watchThePage(pid: number, page: string, ms: number): Promise<Sample[]> {
  const r = await run(await watchBin(), [String(pid), page, String(ms)], { timeoutMs: ms + MINUTE });
  if (r.code !== 0) blocked(`watch of ${page} failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as Sample[];
}

export const UNDO = (n: { identifier: string | null; title: string | null; description: string | null }): boolean =>
  /(^|[-:])undo$/i.test(n.identifier ?? '') || /^Undo\b/.test(n.title ?? '') || /^Undo\b/.test(n.description ?? '');

export const screensDir = (): string => {
  const dir = process.env.DA1844_SCREENS ?? join(tempDir(), 'screens');
  mkdirSync(dir, { recursive: true });
  return dir;
};
