// `deep undo staged:<id>` (#347): a run put back from the copy-on-write copy staged before it, through the hub's socket,
// until the copy is let go. `deep undo sync:<id>` (#148): an Agents page sync undone where you haven't edited a file
// since. An ask's or a decision's handle is undone as its other names undo it (#1814).
import { call, resultOrExit } from './client.js';
import { write } from './write.js';

const USAGE = 'Usage: deep undo staged:<id> | sync:<id> | ask:<id> | decision:<id> | learned --since <ISO 8601 time>';

/** `deep undo <handle>`: exit 0 undone, 1 refused (as once the copy is let go), 2 a usage error, 3 not reached; ask: and decision: exit as deep inbox undo and deep memory overrule. */
export async function undoCommand(args: readonly string[]): Promise<number> {
  if (args[0] === 'learned') return undoLearned(args.slice(1));
  if (args.length !== 1 || args[0]!.startsWith('-')) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  if (args[0]!.startsWith('ask:')) return (await import('./inbox.js')).inboxCommand(['undo', args[0]!]);
  if (args[0]!.startsWith('decision:')) return (await import('./memory.js')).memoryCommand(['overrule', args[0]!]);
  const result = await resultOrExit((socket, token) => args[0]!.startsWith('sync:') ? call(socket, token, 'agents.undo', { sync: args[0] }) : write(socket, token, 'staged.undo', { staged: args[0] }),
    (code) => code === 'handle_syntax' ? 2 : 1);
  if (typeof result === 'number') return result;
  if (typeof result.sync === 'string') {
    for (const note of (result.notes ?? []) as string[]) process.stderr.write(`${note}\n`);
    process.stdout.write(`${result.sync} undone: ${((result.undone ?? []) as string[]).join(', ') || 'nothing was left to put back'}\n`);
    return 0;
  }
  const put = [...result.folders as string[], ...result.files as string[]];
  process.stdout.write(`${String(result.staged)} undone: ${put.join(', ')} hold again what they held before the run\n`);
  return 0;
}

async function undoLearned(args: readonly string[]): Promise<number> {
  const since = args.length === 2 && args[0] === '--since' ? Date.parse(args[1]!) : NaN;
  if (!Number.isFinite(since)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const result = await resultOrExit((socket, token) => call(socket, token, 'learned.undo', { since }), () => 1);
  if (typeof result === 'number') return result;
  const rolled = (result.rolled_back ?? []) as string[];
  process.stdout.write(rolled.length ? `rolled back, newest first: ${rolled.join(', ')}\n` : `nothing learned since ${new Date(since).toISOString()} was in force\n`);
  return 0;
}
