// `deep undo staged:<id>` (#347): a run put back from the copy-on-write copy staged before it, through the hub's socket,
// until the copy is let go. `deep undo sync:<id>` (#148): an Agents page sync undone where you haven't edited a file
// since. An ask's or a decision's handle is undone as its other names undo it (#1814).
import { call, notAnswered, type Reply } from './client.js';
import { write } from './write.js';
import { hubControl } from './paths.js';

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
  let reply: Reply;
  try {
    const { path: socket, token } = hubControl();
    const sync = args[0]!.startsWith('sync:');
    reply = sync ? await call(socket, token, 'agents.undo', { sync: args[0] }) : await write(socket, token, 'staged.undo', { staged: args[0] });
  } catch (error) {
    return notAnswered(error);
  }
  if ('error' in reply) {
    process.stderr.write(`${reply.error.remediation}\n`);
    return reply.error.code === 'handle_syntax' ? 2 : 1;
  }
  if (typeof reply.result.sync === 'string') {
    for (const note of (reply.result.notes ?? []) as string[]) process.stderr.write(`${note}\n`);
    process.stdout.write(`${reply.result.sync} undone: ${((reply.result.undone ?? []) as string[]).join(', ') || 'nothing was left to put back'}\n`);
    return 0;
  }
  const put = [...reply.result.folders as string[], ...reply.result.files as string[]];
  process.stdout.write(`${String(reply.result.staged)} undone: ${put.join(', ')} hold again what they held before the run\n`);
  return 0;
}

async function undoLearned(args: readonly string[]): Promise<number> {
  const since = args.length === 2 && args[0] === '--since' ? Date.parse(args[1]!) : NaN;
  if (!Number.isFinite(since)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  let reply: Reply;
  try {
    const { path: socket, token } = hubControl();
    reply = await call(socket, token, 'learned.undo', { since });
  } catch (error) {
    return notAnswered(error);
  }
  if ('error' in reply) {
    process.stderr.write(`${reply.error.remediation}\n`);
    return 1;
  }
  const rolled = (reply.result.rolled_back ?? []) as string[];
  process.stdout.write(rolled.length ? `rolled back, newest first: ${rolled.join(', ')}\n` : `nothing learned since ${new Date(since).toISOString()} was in force\n`);
  return 0;
}
