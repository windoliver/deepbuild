import { join } from 'node:path';
import { cleanup, flat, Replica, REPO, type SNode, type Snapshot } from '../1461/helpers.ts';

export { cleanup, Replica };

export const MIN = 60_000;
export const FIXTURE = join(REPO, 'tests/acceptance/1807/fixtures/record.events.jsonl');
export const SESSION = '1807e55a-7c1d-4f3e-9b2a-000000000001';
export const ASK = 'ask:01KB1807AK0000000000000002';
export const PAGE = `ask/${ASK.slice('ask:'.length)}`;
export const DEFAULT_LABEL = 'Blue header';
export const PHONE_ANSWER = { id: 'green', label: 'Green header' } as const;
export const UNDO = 'card-undo';

export interface HubCall { method: string; params?: Record<string, unknown>; error?: unknown }
export interface Seen { snapshot: Snapshot; address: string | null; log_pos: number; hub: HubCall[] }

export const said = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 600);

export async function seeAll(r: Replica): Promise<Seen> {
  const reply = await r.must('see', { call: 'see' });
  return { snapshot: reply.snapshot as Snapshot, address: (reply.address ?? null) as string | null, log_pos: Number(reply.log_pos), hub: (reply.hub ?? []) as HubCall[] };
}

export function pageNodes(s: Snapshot): SNode[] {
  const page = flat(s.tree).find((n) => n.id === PAGE);
  return page ? flat(page) : [];
}

export const pageWords = (s: Snapshot): string[] =>
  pageNodes(s).flatMap((n) => [n.name ?? '', typeof n.value === 'string' ? n.value : '']).filter(Boolean);

export const undoOnPage = (s: Snapshot): SNode | undefined =>
  pageNodes(s).find((n) => n.id === UNDO || (n.role === 'button' && /\bUndo\b/.test(n.name ?? '')));

export const showsPhoneAnswer = (s: Snapshot): boolean => pageWords(s).some((w) => w.includes(PHONE_ANSWER.label));

export const undosOfAsk = (calls: HubCall[]): HubCall[] => calls.filter((c) => c.method === 'ask.undo' && c.params?.ask === ASK);

export async function launchOnDefaultedAsk(): Promise<Replica> {
  const r = await Replica.start();
  try {
    await r.launch({ from: 'fixture', fixture: FIXTURE, theme: 'light' });
    await r.open(PAGE);
  } catch (error) {
    await r.stop();
    throw error;
  }
  return r;
}

const core = { v: 1, writer: 'core', actor: 'you', scope: 'you' } as const;

export async function phoneUndoesAndAnswersUnseen(r: Replica): Promise<number> {
  await r.must('the phone\'s undo of the default, reaching the hub and not the app', {
    call: 'feed',
    feed: { session: SESSION, held: true, event: { ...core, id: '01KB2354PH0000000000000001', kind: 'default.undone', subject: ASK, data: { deadline: 1_800_000_000_000 + 86_400_000 } } },
  });
  const answered = await r.must('the phone\'s answer, reaching the hub and not the app', {
    call: 'feed',
    feed: { session: SESSION, held: true, event: { ...core, id: '01KB2354PH0000000000000002', kind: 'ask.answered', subject: ASK, data: { answer: PHONE_ANSWER.id, plan_hash: null, decision: 'none', via: 'phone' } } },
  });
  return Number(answered.log_pos);
}
