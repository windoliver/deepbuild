// `deep "<words>" [--file <path>]... [--json]` (#1342): your words, with any file you attach, to the running hub as
// the app's box sends them. It waits until the card is ready, or the brief is refused, and says which in plain words;
// with --json, the card's ask or the reason. It asks nothing itself: the card comes to your list.
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { call, notAnswered } from './client.js';
import { hubControl } from './paths.js';

const USAGE = 'Usage: deep "<what you want done>" [--file <path>]... [--json]';
/** How often it reads where the brief is, and how long it waits for the card. */
const EVERY_MS = 1000;
const WAIT_MS = 30 * 60_000;

export async function wordsCommand(args: readonly string[]): Promise<number> {
  const files: string[] = [];
  let json = false;
  let words: string | undefined;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json') json = true;
    else if (args[i] === '--file' && args[i + 1]) files.push(resolve(args[++i]!));
    else if (words === undefined) words = args[i];
    else { process.stderr.write(`${USAGE}\n`); return 2; }
  }
  if (!words?.trim()) { process.stderr.write(`${USAGE}\n`); return 2; }
  if (/^\s*what did you learn this week\??\s*$/i.test(words)) return learned(json);
  let key: string | undefined;
  const say = async (): Promise<Record<string, unknown>> => {
    const { path: socket, token } = hubControl();
    const reply = await call(socket, token, 'box.say', { words, files, ...(key ? { key } : {}) });
    if ('error' in reply) throw new Refusal(reply.error.remediation);
    return reply.result as Record<string, unknown>;
  };
  try {
    // The same words again only read where their brief is: nothing new is written.
    let r = await say();
    if (typeof r.key === 'string') key = r.key;
    const cut = Array.isArray(r.cut) ? r.cut.map(String) : [];
    if (!json) for (const line of cut) process.stdout.write(`Cut to an excerpt: ${line}.\n`);
    if (r.state === 'working' && !json) process.stdout.write(`Working on it: ${String(r.heading)}. It shows in your list while the research runs.\n`);
    for (const end = Date.now() + WAIT_MS; (r.state === 'working' || r.state === 'applying') && Date.now() < end;) {
      await sleep(EVERY_MS);
      r = await say();
    }
    if (json) process.stdout.write(`${JSON.stringify(cut.length ? { ...r, cut } : r)}\n`);
    else if (typeof r.unread === 'string') process.stdout.write(`${r.unread}\n`);
    else if (r.state === 'needs you') process.stdout.write(`Its card is ready: deep inbox shows it (${String(r.ask)}).\n`);
    else if (r.state === 'running') process.stdout.write(`${String(r.heading)} is made and running, in ${String(r.folder)}.\n`);
    else if (r.state === 'refused') process.stdout.write(`No card: ${String(r.reason)}\n`);
    else process.stdout.write(`Still working on ${String(r.heading)}; deep shows it in your list.\n`);
    // Words the box can't read ran nothing: 2. A brief its job refused is the table's refused: 1 (#1812).
    return typeof r.unread === 'string' ? 2 : r.state === 'refused' ? 1 : r.state === 'working' ? 3 : 0;
  } catch (error) {
    if (!(error instanceof Refusal)) return notAnswered(error);
    process.stderr.write(`${error.message}\n`);
    return 1;
  }
}
class Refusal extends Error {}

async function learned(json: boolean): Promise<number> {
  const { joinedFor, remoteCall } = await import('./remote.js');
  const joined = joinedFor(process.cwd());
  try {
    const reply = joined ? await remoteCall(joined, 'learn.history', {}) : await call(hubControl().path, hubControl().token, 'learn.history', {});
    if ('error' in reply) {
      process.stderr.write(`${reply.error.remediation}\n`);
      return 1;
    }
    const lines = (reply.result as { lines: string[] }).lines;
    process.stdout.write(`${json ? JSON.stringify({ lines }) : lines.length ? lines.join('\n') : 'Nothing was learned this week.'}\n`);
    return 0;
  } catch (error) {
    return notAnswered(error);
  }
}
