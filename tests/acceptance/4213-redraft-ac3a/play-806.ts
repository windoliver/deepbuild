import { cleanup, tempDir, t393, type JsonObject } from '../806/helpers.ts';
import { openWorld, play } from '../806/replay.ts';
import { ENTRIES_384, ENTRIES_393, HOLDS, settle, type Entry } from '../806/scenarios.ts';
import { CLAUDE, CODEX, openFigures, showFigure } from '../806/figure.ts';

const AGENT_CALLS = new Set(['deep_show', 'render_back', 'deep show', 'revisions', 'messages']);

function entries806(): [string, Entry][] {
  const listed: [string, Entry][] = [
    ...Object.entries(ENTRIES_393).map(([name, entry]): [string, Entry] => [`#393 ${name}`, entry]),
    ...Object.entries(ENTRIES_384).map(([name, entry]): [string, Entry] => [`#384 ${name}`, entry]),
  ];
  for (const hold of HOLDS) {
    for (const [ms, via] of [[1_500, 'deep_show'], [10_000, 'deep_show'], [10_000, 'deep show --check']] as const) {
      listed.push([`#393 settle ${hold} ${ms} ${via}`, settle(hold, ms, via)]);
    }
  }
  return listed;
}

async function playWithoutTheApp(entry: Entry): Promise<void> {
  const scenario = entry.build(tempDir());
  const calls = ((scenario['calls'] ?? []) as JsonObject[]).filter((call) => AGENT_CALLS.has(String(call['call'])));
  const agentsOnly: JsonObject = { ...scenario, calls };
  const opened = await openWorld({ scenario: agentsOnly, app: false, assets: entry.assets, ...(entry.reused ? { reused: entry.reused } : {}) });
  await play(agentsOnly, opened);
}

async function playFigures(): Promise<void> {
  const f = await openFigures({ app: false });
  await showFigure(f, CLAUDE, t393.DOC.a);
  await showFigure(f, CODEX, t393.DOC.b);
  await showFigure(f, CLAUDE, t393.DOC.c);
}

export async function play806(): Promise<{ code: number; late: boolean; tail: string }> {
  const errors: string[] = [];
  const scenarios: [string, () => Promise<void>][] = [
    ...entries806().map(([name, entry]): [string, () => Promise<void>] => [name, () => playWithoutTheApp(entry)]),
    ['#806 figures', playFigures],
  ];
  for (const [name, run] of scenarios) {
    try { await run(); } catch (error) { errors.push(`${name}: ${String((error as Error).message ?? error).slice(0, 400)}`); }
    await cleanup();
  }
  return { code: errors.length, late: false, tail: errors.join('\n') };
}
