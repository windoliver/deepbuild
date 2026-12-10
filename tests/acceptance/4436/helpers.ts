import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { byId, cleanup, flat, Replica, REPO, type HubCall, type Snapshot } from '../1461/helpers.ts';

export { byId, cleanup, Replica, type HubCall, type Snapshot };

export const ID = {
  model: '#4436.61f26435',
  draft: '#4436.72a5e178',
  verbs: '#4436.b0c66c2f',
  opens: '#4436.37b9332d',
} as const;

export const MIN = 60_000;
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const said = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 400);

export const RECORD = join(REPO, 'tests/acceptance/1462/fixtures/record.events.jsonl');
export const CHOICE = 'ask:01KB1462AK0000000000000002';
export const FIXTURE_ASKS = ['ask:01KB1462AK0000000000000001', CHOICE, 'ask:01KB1462AK0000000000000003'];
export const CART = '1462e55a-7c1d-4f3e-9b2a-000000000001';
export const SHOP = 'project/shop';
export const HINT = 'Click Send to send words as reason — Enter never approves';
export const askAddress = (handle: string): string => `ask/${handle.slice('ask:'.length)}`;

export async function replicaOn(address: string, plant?: string): Promise<Replica> {
  const r = await Replica.start(plant ? { plant } : {});
  await r.launch({ from: 'fixture', fixture: RECORD });
  await r.open(address);
  const shown = (await r.see()).address;
  if (shown !== address) {
    await r.stop();
    blocked(`the replica didn't open ${address}: it shows ${said(shown)}`);
  }
  return r;
}

export const valueOf = (s: Snapshot, id: string): unknown => byId(s, id)?.value;
export const nameOf = (s: Snapshot, id: string): string | null => byId(s, id)?.name ?? null;
export const drawnWords = (s: Snapshot): string[] => [
  ...flat(s.tree).flatMap((n) => [n.name ?? '', typeof n.value === 'string' ? n.value : '']),
  ...(s.runs ?? []).map((r) => r.text),
].filter(Boolean);

export async function typeInBox(r: Replica, words: string): Promise<void> {
  await r.type({ id: 'box-draft' }, words);
  await r.wait(300);
}

export async function setBox(r: Replica, words: string): Promise<void> {
  await r.must(`setting the box to "${words}"`, { call: 'act', locator: { id: 'box-draft' }, act: { kind: 'set', value: words } });
  await r.wait(300);
}

export async function pressSend(r: Replica): Promise<void> {
  await r.click({ id: 'box-send' }, "a click on the box's send control");
  await r.wait(1000);
}

export const moveWindow = (r: Replica): Promise<Record<string, unknown>> =>
  r.must('resizing the window', { call: 'resize', resize: { size: [1200, 800] } });

export const refuseWrites = (r: Replica): Promise<Record<string, unknown>> =>
  r.must('BLOCKED: the hub refusing writes (README, Pinned 3)', { call: 'hub', hub: { state: 'refusing' } });

export const SENDS = ['ask.answer', 'box.say', 'session.note'];
export const sendsIn = (hub: HubCall[]): HubCall[] => hub.filter((c) => SENDS.includes(c.method));
export const callError = (c: HubCall): unknown => (c as unknown as { error?: unknown }).error;

export const MODEL_DIR = join(REPO, 'formal/tla-ux');
export const MODEL = 'UniversalTypeBox.tla';
export const JAVA = process.env.JAVA ?? '/private/tmp/doneright-tla-validate/toolchain/jdk-21.0.13.1+2-jre/Contents/Home/bin/java';
export const TLA2TOOLS = process.env.TLA2TOOLS ?? '/private/tmp/doneright-tla-validate/toolchain/tla2tools.jar';
export const INVARIANTS = ['NoLostDraftOnRefusalOrError', 'NoSilentDeadKey', 'ExplicitActionPreview', 'UniversalRouting', 'DraftedProposalOpensCard'] as const;
export const PLANTED: Record<string, (typeof INVARIANTS)[number]> = {
  'clears-on-refusal': 'NoLostDraftOnRefusalOrError',
  'silent-return': 'NoSilentDeadKey',
  'send-reads-send': 'ExplicitActionPreview',
  'ask-starts-work': 'UniversalRouting',
  'session-not-steered': 'UniversalRouting',
  'rule-as-new-project': 'UniversalRouting',
  'draft-waits-for-click': 'DraftedProposalOpensCard',
};

export interface Tlc { code: number | null; out: string }

export function runTlc(cfg: string): Promise<Tlc> {
  if (!existsSync(JAVA)) blocked(`no Java at ${JAVA}; set JAVA`);
  if (!existsSync(TLA2TOOLS)) blocked(`no tla2tools.jar at ${TLA2TOOLS}; set TLA2TOOLS`);
  if (!existsSync(join(MODEL_DIR, MODEL))) return Promise.resolve({ code: null, out: `no model at formal/tla-ux/${MODEL}` });
  if (!existsSync(join(MODEL_DIR, cfg))) return Promise.resolve({ code: null, out: `no config at formal/tla-ux/${cfg}` });
  const meta = mkdtempSync('/tmp/dt4436-');
  return new Promise((resolve) => {
    execFile(JAVA, ['-cp', TLA2TOOLS, 'tlc2.TLC', '-workers', '2', '-metadir', meta, '-config', cfg, MODEL], { cwd: MODEL_DIR, timeout: 10 * MIN, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      rmSync(meta, { recursive: true, force: true });
      const code = error ? (typeof error.code === 'number' ? error.code : -1) : 0;
      resolve({ code, out: `${stdout}${stderr}` });
    });
  });
}

export const violatedIn = (out: string): string[] => [...out.matchAll(/Invariant (\w+) is violated/g)].map((m) => m[1]!);
export const distinctStates = (out: string): number => Number(/([\d,]+) distinct states found/.exec(out)?.[1]?.replace(/,/g, '') ?? 0);

export function invariantsOf(cfg: string): string[] {
  const path = join(MODEL_DIR, cfg);
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8').replace(/\\\*.*$/gm, '');
  const out: string[] = [];
  for (const m of text.matchAll(/\bINVARIANTS?\b([\s\S]*?)(?=\n[A-Z_]{4,}\b|$)/g)) out.push(...m[1]!.split(/\s+/).filter(Boolean));
  return out;
}
