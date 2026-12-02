import type { Gated } from './wire.js';

type Entry = { match?: unknown; reason?: unknown; next_step?: unknown };
type Ask = NonNullable<Gated['asks']>[number];

export const ASKING = /^(?:dispatch:workflow$|production:\S|workflow:costs(?:\s|$))/;

export function asksOf(matched: readonly string[], entries: Record<string, Entry | undefined>, notes: Record<string, string> | undefined, data: Record<string, unknown>): Ask[] {
  const command = typeof data.command === 'string' ? data.command : undefined;
  const path = Array.isArray(data.paths) && typeof data.paths[0] === 'string' ? data.paths[0] : undefined;
  return matched.flatMap((rule): Ask[] => {
    const entry = entries[rule];
    const match = String(entry?.match ?? '');
    const note = notes?.[rule] ?? '';
    const words = String(entry?.reason ?? '');
    if (match === 'dispatch:workflow' && command) {
      return [{ rule, words, source: 'effect.dispatch', target: command, question: `Run \`${command}\`? It dispatches a workflow, which runs only with the person's yes. ${note}`.trim() }];
    }
    if (match.startsWith('production:') && command) {
      const env = /environment (\S+):/.exec(note)?.[1];
      const local = match.split(/\s+/).find((w) => w.startsWith('after:'))?.slice('after:'.length);
      const question = `Run \`${command}\`? It changes ${env ? `${env}, ` : ''}an environment your wiki marks as production, which changes only with the person's yes.`;
      const proof = local && env ? { local: { command: command.split(env).join(local), words: `${String(entry?.reason)} ${String(entry?.next_step)}` } } : {};
      return [{ rule, words, source: 'production.write', target: command, question, ...proof }];
    }
    if (/^workflow:costs(?:\s|$)/.test(match) && path) {
      return [{ rule, words, source: 'workflow.cost', target: `${String(data.kind)} ${path}`, question: `Make this ${String(data.kind)} of \`${path}\`? ${note}` }];
    }
    return [];
  });
}
