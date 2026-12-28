import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { openRecord } from '../../../packages/record/src/index.ts';
import { askSources, openAsks } from '../../../packages/asks/src/index.ts';
import { shownPlanHash, withPlans } from '../plans.ts';
import { cleanup as cleanup16, deep, makeHome, openAs, startHub, tokenOf, type Conn, type Hub, type Line, type Ran } from '../16/helpers.ts';
import { approve, newDevice, newOnce, signNew, type Device, type Seeded } from '../1579/helpers.ts';
import { Confirmer } from '../34/helpers.ts';

export { Confirmer, approve, newDevice, newOnce, signNew, type Device, type Line, type Ran, type Seeded };

export const ME = userInfo().username;

export const AC1 = '#1339.3ba2d2fc';
export const AC2 = '#1339.21ffdf6c';
export const AC3 = '#1339.e868e82f';
export const AC4 = '#1339.50fe2d88';

export const ON_LINUX = process.platform === 'linux';
export const ON_MAC = process.platform === 'darwin';

export const SEAT = 'DEEP_HUB_TEST_SEAT';
export const LOGINCTL = 'DEEP_HUB_TEST_LOGINCTL';
export const PLANT_ANSWER_ON_TOKEN = 'answer-on-token';
export const PLANT_PAIRS_OFF_CONSOLE = 'pairs-off-console';
export const PLANT_SETUP_SKIPS_LINGER = 'setup-skips-linger';
export const PLANT_LINGER_NEVER_CHECKED = 'linger-never-checked';
export const UNIT = 'deepbuild-hub.service';
export const ONCE_POINTER = '/params/signature/signed/once';
export const DEVICE_POINTER = '/params/signature/signed/device';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
export const said = (reply: Line): string => JSON.stringify(reply.error ?? reply.result ?? reply).slice(0, 800);
export const ranShown = (r: Ran): string => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(0, 1500))}, stderr ${JSON.stringify(r.stderr.slice(0, 1500))}`;

export type Seat = 'console' | 'ssh';

export interface Host {
  home: string; tmp: string; hub: Hub; cli: Conn; hubId: string; asks: Seeded[];
  seatFile: string; plant?: string;
}
const conns: Conn[] = [];
export async function cleanup(): Promise<void> {
  for (const c of conns.splice(0)) c.close();
  await cleanup16();
}

async function seedAsks(root: string, questions: readonly string[]): Promise<Seeded[]> {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const now = () => Date.now();
  const record = await openRecord({ path: join(root, 'ledger.db'), now });
  const core = withPlans(await openAsks({ record, now, deliver: () => undefined }));
  const row = askSources().find((r) => r.source === 'effect.push');
  if (!row) throw Error('BLOCKED: setup: ask.sources@1 has no row effect.push');
  const fixture = row.fixture.ask as Line;
  const out: Seeded[] = [];
  for (const question of questions) {
    const ask: Line = {
      ...fixture, question, key: sha256(`#1339 ${question}`), deadline: now() + 86_400_000,
      pinned_to: { ...(fixture.pinned_to as Line), ref: (fixture.pinned_to as Line).kind === 'commit' ? sha256(question).slice(0, 40) : sha256(question) },
    };
    const handle = await core.raise({ writer: 'core', actor: 'you', scope: 'you' }, 'effect.push', ask);
    out.push({ handle, question, source: 'effect.push', options: ask.options as Seeded['options'], plan_hash: await shownPlanHash(core, handle) });
  }
  await record.close();
  return out;
}

function writeScript(file: string, text: string): string {
  writeFileSync(file, text);
  chmodSync(file, 0o755);
  return file;
}

async function startHost(o: { questions: readonly string[]; plant?: string | undefined; seat: Seat; env: (tmp: string) => Record<string, string> }): Promise<Host> {
  const home = makeHome();
  const tmp = join(home, '..');
  const asks = await seedAsks(join(home, '.deepbuild'), o.questions);
  const seatFile = join(tmp, 'seat');
  writeFileSync(seatFile, `${o.seat}\n`);
  const hub = await startHub({ home, env: { ...o.env(tmp), [SEAT]: seatFile, TZ: 'UTC' }, ...(o.plant ? { plant: o.plant } : {}) }, 120_000);
  const cli = await openAs(hub.socket, 'cli', tokenOf(hub.root));
  conns.push(cli);
  const hubId = cli.hello?.hub;
  if (typeof hubId !== 'string' || !hubId) throw Error(`BLOCKED: setup: the hub's hello names no hub ID: ${JSON.stringify(cli.hello)}`);
  return { home, tmp, hub, cli, hubId, asks, seatFile, ...(o.plant ? { plant: o.plant } : {}) };
}

export const hostNobodySitsAt = (o: { questions: readonly string[]; plant?: string }): Promise<Host> => startHost({
  ...o,
  seat: 'console',
  env: (tmp) => ({ DEEP_HUB_TEST_POLKIT: writeScript(join(tmp, 'pkcheck'), "#!/bin/sh\necho 'Error checking for authorization dev.deepbuild.confirm: No authentication agent found.' >&2\nexit 1\n") }),
});

export const macHostOffConsole = (o: { questions: readonly string[]; confirm: Confirmer; plant?: string }): Promise<Host> => startHost({
  ...o,
  seat: 'ssh',
  env: () => ({ DEEP_HUB_TEST_CONFIRM: o.confirm.path }),
});

export function sitAt(h: Host, seat: Seat): void {
  writeFileSync(h.seatFile, `${seat}\n`);
}

const SSH_SESSION = { SSH_CONNECTION: '203.0.113.7 52114 192.0.2.10 22', SSH_CLIENT: '203.0.113.7 52114 22', SSH_TTY: '/dev/pts/7' };
const NO_SSH = { SSH_CONNECTION: undefined, SSH_CLIENT: undefined, SSH_TTY: undefined };

export function deepPairFrom(h: Host, seat: Seat): Promise<Ran> {
  sitAt(h, seat);
  return deep(h.home, ['pair'], { env: seat === 'ssh' ? SSH_SESSION : NO_SSH, cwd: h.tmp, timeoutMs: 60_000 });
}

export const codeLines = (r: Ran): string[] => r.stdout.split('\n').map((l) => l.trim()).filter((l) => /^[0-9A-Za-z]{12}$/.test(l.replace(/-/g, '')));
export const codeOf = (r: Ran): string | undefined => (r.code === 0 ? codeLines(r).at(-1) : undefined);

export async function pairFrom(h: Host, seat: Seat, device: Device, code: string): Promise<Line> {
  sitAt(h, seat);
  const reply = await h.cli.call('device.pair', { name: device.name, public_key: device.publicKey, code }, 20_000);
  const id = reply.result?.device;
  if (typeof id === 'string') device.id = id;
  return reply;
}

export const signedApproval = (h: Host, ask: Seeded, device: Device, once?: string): Line =>
  signNew('ask.answer', approve(ask), device, { hub: h.hubId, at: Date.now(), ...(once ? { once } : {}) });

export const answerFromCli = (h: Host, params: Line): Promise<Line> => h.cli.call('ask.answer', params, 30_000);

export async function outcomeOf(h: Host, ask: string): Promise<string | undefined> {
  const reply = await h.cli.call('inbox.read', {}, 30_000);
  const rows = (reply.result?.asks ?? []) as Line[];
  return rows.find((r) => r.ask === ask)?.outcome as string | undefined;
}

export const pointerOf = (reply: Line): string => String(reply.error?.path ?? '');

export interface Linger { bin: string; state: string; log: string; program: string }
export function standInLoginctl(bin: string, lingering: boolean): Linger {
  mkdirSync(bin, { recursive: true });
  const state = join(bin, 'linger.state');
  const log = join(bin, 'loginctl.log');
  writeFileSync(state, lingering ? 'yes\n' : 'no\n');
  const program = writeScript(join(bin, 'loginctl'), [
    '#!/bin/sh',
    `printf 'loginctl %s\\n' "$*" >> '${log}'`,
    'case " $* " in',
    `  *" enable-linger"*) echo yes > '${state}' ;;`,
    `  *" disable-linger"*) echo no > '${state}' ;;`,
    `  *" show-user"*) v=$(cat '${state}'); case " $* " in *" --value"*) echo "$v" ;; *) echo "Linger=$v" ;; esac ;;`,
    '  *) echo "loginctl stand-in: $* is not stood in for" >&2; exit 1 ;;',
    'esac',
    '',
  ].join('\n'));
  return { bin, state, log, program };
}
export const lingering = (l: Linger): boolean => readFileSync(l.state, 'utf8').trim() === 'yes';
export const loginctlCalls = (l: Linger): string[] => (existsSync(l.log) ? readFileSync(l.log, 'utf8').split('\n').filter(Boolean) : []);

export interface Item { item: string; agent: string; code: string; level: string; evidence: string; fix: string }
export const itemsOf = (stdout: string): Item[] => stdout.split('\n').flatMap((raw) => {
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' && typeof (v as Item).item === 'string' && typeof (v as Item).level === 'string' ? [v as Item] : [];
  } catch {
    return [];
  }
});
export const itemShown = (i: Item): string => `${i.item} ${i.level} (${i.code}): ${i.evidence}; fix: ${i.fix}`;
export const aboutLingering = (i: Item): boolean => /linger/i.test(`${i.item} ${i.evidence} ${i.fix}`);
export const namesUnit = (i: Item): boolean => `${i.evidence} ${i.fix}`.includes(UNIT);
