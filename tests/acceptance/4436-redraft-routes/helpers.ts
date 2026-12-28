import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { byId, cleanup, Replica, tempDir, type HubCall, type Snapshot } from '../1461/helpers.ts';
import { distinctStates, INVARIANTS, invariantsOf, RECORD, runTlc, said, SHOP, violatedIn } from '../4436/helpers.ts';

export { byId, cleanup, distinctStates, INVARIANTS, invariantsOf, Replica, runTlc, said, SHOP, violatedIn, type HubCall, type Snapshot };

export const ID = {
  model: '#4436.61f26435',
  routes: '#4436.b0c66c2f',
} as const;

export const MIN = 60_000;
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export const DOCS = 'project/docs';
export const HOME = 'page/home';
export const KNOWN_LINK = 'https://github.com/acme/shop';
export const UNKNOWN_LINK = 'https://github.com/acme/billing';
export const OPEN_PROJECT = 'Open project';
export const ADD_REPO = 'Add repo';
export const ASK_DEEPBUILD = 'Ask DeepBuild';
export const LEARNED = 'what did you learn?';
export const COSTS = 'what costs me most?';
export const OTHER_QUESTION = 'how many sessions ran today?';
export const DEAD_ENDS = [/The box can(?:'|’)t read/, /The box reads:/];

export const LESSONS = [
  { id: 'guard:01KB4436LS0000000000000001', kind: 'guard', text: 'Never run `rm -rf build` in shop', claim: 'wiki:repos/shop#c1', scope: 'repo:shop', sources: [], rank: 1 },
  { id: 'shared-rule:01KB4436LS0000000000000002', kind: 'shared-rule', text: 'Run the cart tests before every push', claim: 'wiki:rules#c2', scope: 'you', sources: [], rank: 2 },
];
const usd = (subject: string, value: number) => ({ id: 'spend.usd', subject, value, unit: 'usd', source: 'record', age_ms: 0, basis: 'observed', status: 'current', agreement: null, cost: { basis: 'reported', usd: value }, complete: true });
export const PARTS = [
  { subject: 'task:01KB1462TK0000000000000001', title: 'Cart totals', value: 4.1 },
  { subject: 'task:01KB1462TK0000000000000002', title: 'Release notes', value: 12.75 },
  { subject: 'task:01KB1462TK0000000000000003', title: 'Search index', value: 0.9 },
];
export const COSTLIEST = PARTS[1]!;
export const READS = {
  'memory.list': { lessons: LESSONS, rejected: [] },
  'numbers.read': {
    rows: [
      ...PARTS.map((p) => usd(p.subject, p.value)),
      { id: 'tokens.session', subject: '1462e55a-7c1d-4f3e-9b2a-000000000004', value: 980000, unit: 'tokens', source: 'record', age_ms: 0, basis: 'observed', status: 'current', agreement: null, complete: true },
    ],
    decision_one: [],
  },
};

export function fixtureWithShopOrigin(): string {
  const dir = tempDir();
  const checkout = join(dir, 'shop');
  mkdirSync(checkout, { recursive: true });
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', HOME: dir };
  execFileSync('git', ['init', '-q'], { cwd: checkout, env });
  execFileSync('git', ['remote', 'add', 'origin', KNOWN_LINK], { cwd: checkout, env });
  const lines = readFileSync(RECORD, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { project_id: string; event: { kind: string; data: Record<string, unknown> } });
  for (const l of lines) if (l.project_id === 'shop' && l.event.kind === 'session.start') l.event.data.worktree = checkout;
  const file = join(dir, 'record.events.jsonl');
  writeFileSync(file, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
  return file;
}

export async function replicaAt(address: string, plant?: string): Promise<Replica> {
  const r = await Replica.start(plant ? { plant } : {});
  if (address === HOME) await r.launch({ from: 'empty', reads: READS });
  else {
    await r.launch({ from: 'fixture', fixture: fixtureWithShopOrigin(), reads: READS });
    await r.open(address);
  }
  const shown = (await r.see()).address;
  if (shown !== address) {
    await r.stop();
    blocked(`the replica didn't show ${address}: it shows ${said(shown)}`);
  }
  return r;
}

export const nameOf = (s: Snapshot, id: string): string | null => byId(s, id)?.name ?? null;
export const valueOf = (s: Snapshot, id: string): unknown => byId(s, id)?.value;

export async function typeInBox(r: Replica, words: string): Promise<void> {
  await r.must(`setting the box to "${words}"`, { call: 'act', locator: { id: 'box-draft' }, act: { kind: 'set', value: words } });
  await r.wait(300);
}

export async function pressSend(r: Replica): Promise<void> {
  await r.click({ id: 'box-send' }, "a click on the box's send control");
  await r.wait(1500);
}

export async function recordLength(r: Replica): Promise<number> {
  const stored = await r.must('reading the replica record', { call: 'stored' });
  return Array.isArray(stored.events) ? stored.events.length : blocked(`stored gave no events: ${said(stored)}`);
}

export const isRead = (method: string): boolean => method === 'box.route' || (method !== 'row.read' && /\.(read|list)$/.test(method));
export const writesIn = (hub: HubCall[]): HubCall[] => hub.filter((c) => !isRead(c.method));

export const reachesBoxSay = (c: HubCall): boolean => c.method === 'box.say';

export function deadEndsIn(line: string | null): string[] {
  return DEAD_ENDS.filter((re) => re.test(line ?? '')).map((re) => `the reply line is the 5-regex dead end ${re}: ${said(line)}`);
}

export const PLANTED_CONFIGS: Record<string, string> = {
  'link-as-new-project': 'UniversalRouting',
  'question-starts-work': 'UniversalRouting',
};
