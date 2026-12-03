import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { allEvents, childEnv, cleanup, CLI, DAY, makeWorld, NODE, run, Session, shown, startHub, stopHub, type Hub, type World } from './helpers.ts';

const OLD = 'packages/dev/**';
const NEW = 'packages/dev/render/**';
const RULE_FILE = '.github/instructions/dev.instructions.md';
const RULE_TEXT = `---\napplyTo: "${OLD}"\n---\n- Run the dev package's checks before you hand a change back.\n`;

const FILES: Record<string, string> = {
  [RULE_FILE]: RULE_TEXT,
  'AGENTS.md': '- Keep each change small.\n',
  'packages/dev/render/canvas.ts': 'export const canvas = 1;\n',
  'packages/dev/render/paint.ts': 'export const paint = 1;\n',
  'packages/dev/renderer/frame.ts': 'export const frame = 1;\n',
  'packages/dev/src/a.ts': 'export const a = 1;\n',
  'packages/dev/src/b.ts': 'export const b = 1;\n',
  'packages/dev/README.md': '# dev\n',
  'packages/devtools/cli.ts': 'export const cli = 1;\n',
  'packages/dev-render/view.ts': 'export const view = 1;\n',
  'packages/render/gl.ts': 'export const gl = 1;\n',
  'packages/app/main.ts': 'export const main = 1;\n',
  'web/app.ts': 'export const app = 1;\n',
  'src/index.ts': 'export const index = 1;\n',
};

const READS = {
  r: [['packages/dev/render/canvas.ts', 'web/app.ts'], ['packages/dev/render/paint.ts', 'packages/dev/src/a.ts'], ['packages/dev/render/canvas.ts', 'packages/dev/render/paint.ts']],
  d: [['packages/dev/src/a.ts', 'src/index.ts'], ['packages/dev/renderer/frame.ts', 'web/app.ts'], ['packages/dev/README.md'], ['web/app.ts', 'packages/dev/src/b.ts']],
  n: [['web/app.ts'], ['packages/devtools/cli.ts', 'src/index.ts'], ['packages/app/main.ts'], ['packages/render/gl.ts', 'web/app.ts'], ['packages/dev-render/view.ts'], ['src/index.ts', 'packages/app/main.ts']],
} as const;
const WEEKS = ['nnrnndnndn', 'ndnndnndnn', 'nnnrnndnnn', 'rndnndnnnd'];
const DAYS_AGO = [27, 20, 13, undefined];

interface Planned { week: number; kind: 'r' | 'd' | 'n'; reads: readonly string[]; session?: Session }
const plan = (): Planned[] => {
  const seen = { r: 0, d: 0, n: 0 };
  return WEEKS.flatMap((letters, week) => [...letters].map((letter) => {
    const kind = letter as Planned['kind'];
    const reads = READS[kind][seen[kind]++ % READS[kind].length]!;
    return { week, kind, reads };
  }));
};

afterAll(async () => {
  await cleanup();
}, 60_000); // deadline: stopping this suite's processes is bounded, never waited on forever

async function month(w: World, planned: Planned[], t0: number): Promise<Hub> {
  let hub: Hub | undefined;
  for (let week = 0; week < WEEKS.length; week++) {
    if (hub) await stopHub(hub);
    const ago = DAYS_AGO[week];
    hub = await startHub(w, ago === undefined ? undefined : t0 - ago * DAY);
    for (const p of planned.filter((x) => x.week === week)) {
      const s = new Session(w, hub);
      p.session = s;
      await s.start();
      for (const file of p.reads) await s.read(file);
      await s.end();
    }
  }
  return hub!;
}

const reach = (w: World, scope: string, json: boolean) =>
  run(NODE, [CLI, 'rules', 'reach', '--repo', w.repo, '--scope', scope, ...(json ? ['--json'] : [])], { env: childEnv(w.home), timeoutMs: 60_000 }); // deadline: a preview that hangs fails the test, never waits on it

function order(text: string, handles: readonly string[]): boolean {
  let at = -1;
  for (const h of handles) {
    const next = text.indexOf(h, at + 1);
    if (next < 0) return false;
    at = next;
  }
  return true;
}

it('#344.ba9f0acc rescoping a rule from packages/dev/** to packages/dev/render/** shows, before save, 12 of the fixture month\'s 40 sessions under the old scope and 3 under the new, each by handle, newest first', async () => {
  const t0 = Date.now();
  const planned = plan();
  const total = planned.length;
  const oldMatches = planned.filter((p) => p.kind !== 'n');
  const newMatches = planned.filter((p) => p.kind === 'r');
  if (total !== 40 || oldMatches.length !== 12 || newMatches.length !== 3) throw Error(`BLOCKED: the fixture month must hold 40 sessions, 12 under ${OLD} and 3 under ${NEW}: it holds ${total}, ${oldMatches.length} and ${newMatches.length}`);

  const w = makeWorld(FILES);
  const hub = await month(w, planned, t0);
  const ids = new Set<string>(planned.map((p) => p.session!.id));
  const recorded = await allEvents(hub);
  const starts = recorded.filter((e) => e.kind === 'session.start' && ids.has(String(e.session)));
  const calls = recorded.filter((e) => e.kind === 'tool.before' && ids.has(String(e.session)) && Array.isArray(e.data.paths) && e.data.paths.length);
  const reads = planned.reduce((n, p) => n + p.reads.length, 0);
  if (starts.length !== total || calls.length !== reads) throw Error(`BLOCKED: the record must hold the fixture month's ${total} session starts and ${reads} tool calls with their paths before any preview: it holds ${starts.length} and ${calls.length}`);
  const first = Math.min(...calls.map((e) => e.ts));
  if (!(first <= t0 - 26 * DAY && first >= t0 - 28 * DAY)) throw Error(`BLOCKED: the fixture month's first tool call must be recorded 27 days back (deep-hook's stamp, DEEP_HOOK_TEST_CLOCK_NS): it is at ${new Date(first).toISOString()}`);

  const ruleBefore = readFileSync(join(w.repo, RULE_FILE));
  const posBefore = recorded.length ? recorded[recorded.length - 1]!.log_pos : 0;
  const newestFirst = (list: Planned[]) => list.map((p) => p.session!.handle).reverse();
  const expectOld = newestFirst(oldMatches);
  const expectNew = newestFirst(newMatches);
  const outside = planned.filter((p) => p.kind === 'n').map((p) => p.session!.handle);

  for (const [scope, expected, label] of [[OLD, expectOld, 'old'], [NEW, expectNew, 'new']] as const) {
    const ran = await reach(w, scope, true);
    expect(ran.code, `#344.ba9f0acc the preview of the ${label} scope ${scope} must answer: ${shown(ran)}`).toBe(0);
    let result: { sessions?: { handle?: unknown }[] } = {};
    try { result = JSON.parse(ran.stdout.trim()) as typeof result; } catch { result = {}; }
    const handles = (result.sessions ?? []).map((s) => String(s.handle));
    expect(handles.length, `#344.ba9f0acc the preview of the ${label} scope ${scope} must count ${expected.length} of the fixture month's ${total} sessions; it shows ${handles.length}: ${handles.join(', ')}`).toBe(expected.length);
    expect(handles, `#344.ba9f0acc the preview of the ${label} scope ${scope} must name each of its ${expected.length} sessions by handle, newest first; it shows ${handles.length}: ${handles.join(', ')}`).toEqual(expected);

    const said = await reach(w, scope, false);
    expect(said.code, `#344.ba9f0acc the preview of the ${label} scope ${scope}, in words, must answer: ${shown(said)}`).toBe(0);
    const counts: string[] = said.stdout.replace(/session:[0-9A-Za-z-]+/g, '').match(/\b\d+\b/g) ?? [];
    expect(counts.includes(String(expected.length)), `#344.ba9f0acc the preview of the ${label} scope ${scope}, in words, must name the count ${expected.length}: ${JSON.stringify(said.stdout.slice(0, 600))}`).toBe(true);
    expect(order(said.stdout, expected), `#344.ba9f0acc the preview of the ${label} scope ${scope}, in words, must name its ${expected.length} sessions by handle, newest first: ${JSON.stringify(said.stdout.slice(0, 3000))}`).toBe(true);
    const strays = [...outside, ...(label === 'new' ? expectOld.filter((h) => !expectNew.includes(h)) : [])].filter((h) => said.stdout.includes(h));
    expect(strays, `#344.ba9f0acc the preview of the ${label} scope ${scope}, in words, must name no session that made no tool call inside it`).toEqual([]);
  }

  expect(readFileSync(join(w.repo, RULE_FILE)).equals(ruleBefore), `#344.ba9f0acc the previews come before save: ${RULE_FILE} must still read applyTo ${OLD}`).toBe(true);
  const after = (await allEvents(hub)).filter((e) => e.log_pos > posBefore);
  const jobs = after.filter((e) => e.kind.startsWith('job.'));
  expect(jobs.map((e) => `${e.kind} at log_pos ${e.log_pos}`), '#344.ba9f0acc the previews read the record alone and start no job').toEqual([]);
}, 900_000); // deadline: forty sessions over four hub runs, then four previews; a hang fails the test
