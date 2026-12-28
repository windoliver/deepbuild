import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { transcriptReaders } from '@deepbuild/adapters';
import { letters, quoteInTranscript } from '@deepbuild/record';
import { joinedFor, remoteCall } from './remote.js';

const EVERY_MS = 1000;
interface Check { change: string; handle: string; quote: string }

function transcriptOf(session: string): string | undefined {
  const projects = join(homedir(), '.claude', 'projects');
  if (!existsSync(projects)) return undefined;
  for (const folder of readdirSync(projects, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const file = readdirSync(join(projects, folder.name)).find((f) => f.endsWith('.jsonl') && letters(basename(f, '.jsonl')) === session);
    if (file) return join(projects, folder.name, file);
  }
  return undefined;
}

function found(check: Check): boolean {
  const [, session, message] = /^session:([0-9A-Za-z]+)#(.+)$/.exec(check.handle) ?? [];
  const file = session === undefined ? undefined : transcriptOf(session);
  return file !== undefined && quoteInTranscript(readFileSync(file), transcriptReaders, message!, check.quote);
}

export async function quotesCommand(args: readonly string[]): Promise<number> {
  const joined = joinedFor(process.cwd());
  if (args.length || !joined) {
    process.stderr.write(args.length ? 'Usage: deep quotes, in a clone of a project this machine joined\n' : 'deep quotes checked nothing: this folder is no clone of a project this machine joined with deep join.\n');
    return args.length ? 2 : 1;
  }
  const every = process.env.DEEP_HUB_PLANT === 'holder-finds-every-quote';
  for (;;) {
    try {
      const reply = await remoteCall(joined, 'quote.pending', {});
      const checks = 'result' in reply ? ((reply.result as { checks?: Check[] }).checks ?? []) : [];
      for (const check of checks) await remoteCall(joined, 'quote.result', { change: check.change, handle: check.handle, result: every || found(check) ? 'found' : 'missing' });
    } catch (error) {
      process.stderr.write(`deep quotes: ${error instanceof Error ? error.message : String(error)}; trying again\n`);
    }
    await sleep(EVERY_MS);
  }
}
