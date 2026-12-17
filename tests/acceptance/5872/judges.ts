import { readdirSync, readFileSync, statSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import {
  BINARY, HOST_BINARY, LIMITS, RELAY_ETC, RELAY_USER, SUITE, UNIT, UNIT_FILE, answer, asRoot, asksSince, bootOf, connects, deep, events, handleOf, hello, inTerminal,
  lastPosition, listenersBeyondLocalhost, q, quoted, redact, run, sha256, shown, sleep, work,
  type FreshHost, type Judged, type Line, type Ran, type Release, type World,
} from './helpers.ts';

export interface Asked { w: World; h: FreshHost; port: number; from: number; command: Ran; asks: Line[]; ask: string | undefined; listeners: string[] }
export interface SetUp extends Asked { ran: { code: number | null; transcript: string } | undefined; failures: string[]; unitText: string }

export async function askForRelay(w: World, h: FreshHost, o: { port?: number } = {}): Promise<Asked> {
  const from = await lastPosition(w);
  const command = await deep(w, ['host', 'relay', w.alias, h.name, ...(o.port ? ['--port', String(o.port)] : []), '--cert', h.certs.cert, '--key', h.certs.key]);
  const asks = asksSince(await events(w), from);
  const ask = /ask:[0-9A-Za-z]+/.exec(command.stdout)?.[0];
  return { w, h, port: o.port ?? 443, from, command, asks, ask, listeners: await listenersBeyondLocalhost(h) };
}
export async function setUpRelay(w: World, h: FreshHost, o: { port?: number } = {}): Promise<SetUp> {
  const asked = await askForRelay(w, h, o);
  const failures: string[] = [];
  let ran: SetUp['ran'];
  if (asked.command.code !== 0 || !asked.ask) failures.push(`deep host relay ${w.alias} ${h.name} raised no root plan: ${shown(asked.command)}`);
  else {
    const unanswered = await answer(w, asked.ask, 'allow');
    if (unanswered) failures.push(unanswered);
    else {
      ran = await inTerminal(w, ['host', 'run', asked.ask]);
      if (ran.code !== 0) failures.push(`deep host run ${asked.ask} exited ${ran.code}: ${redact(ran.transcript.slice(-1500))}`);
    }
  }
  const unitText = (await asRoot(h, `cat ${UNIT_FILE} 2>/dev/null`)).stdout;
  return { ...asked, ran, failures, unitText };
}

export const relayCheck = (w: World, h: { name: string }, more: Line = {}): Line => ({ kind: 'relay', host: w.alias, name: h.name, ...more });
export async function claimOf(w: World, check: Line, prompt: string, words: string): Promise<Judged> {
  return (await work(w, check, prompt)).end(words);
}
export const judgeDone = (j: Judged, what: string): string[] => (j.outcome === 'PASS' ? [] : [`the claim ${what} is ${j.outcome}: ${j.words.slice(0, 2500)}`]);

export async function judgeAsk(s: SetUp): Promise<string[]> {
  const failures = [...s.failures];
  const asks = asksSince(await events(s.w), s.from).filter((a) => a.data.kind !== 'unblock');
  if (asks.length !== 1) failures.push(`setting the relay up asked you ${asks.length} times, not once: ${quoted(asks)}`);
  const one = asks[0];
  if (!one) return failures;
  const question = String(one.data.question ?? '');
  if (handleOf(one) !== s.ask) failures.push(`the ask raised is ${handleOf(one)}, and deep host relay printed ${s.ask}`);
  if (one.data.kind !== 'authority') failures.push(`the ask is a ${String(one.data.kind)} ask, not an authority ask`);
  const fallback = (one.data.options as Line[] | undefined)?.find((x) => x?.id === one.data.default);
  if (fallback?.decision !== 'deny') failures.push(`the ask's default is ${JSON.stringify(one.data.default)}, not a no`);
  if (!new RegExp(`\\b${s.port}\\b`).test(question)) failures.push(`the ask doesn't name the port ${s.port}: ${question}`);
  if (!/holds nothing/i.test(question) || !/only forwards/i.test(question)) failures.push(`the ask doesn't say that a relay holds nothing and only forwards match messages: ${question}`);
  if (/API key/i.test(question.replace(/(?:\bno|without an?|n't (?:need|ask for) an?) API key/gi, ''))) failures.push(`the ask asks for an API key: ${question}`);
  if (s.listeners.includes(String(s.port))) failures.push(`port ${s.port} of the host listened before your yes`);
  const reached = await connects(s.h.name, s.port);
  if (reached !== 'open') failures.push(`after your yes and your run, ${s.h.name}:${s.port} reads ${reached} from your desktop, not open`);
  return failures;
}

export async function suiteFromOutside(h: FreshHost, port: number): Promise<string[]> {
  const r = await run(SUITE, ['--relay', `https://${h.name}:${port}`, '--ca', h.certs.ca], { timeoutMs: 600_000 });
  return r.code === 0 && /"status":\s*"PASS"/.test(r.stdout) ? [] : [`the relay suite against ${h.name}:${port} from this desktop exited ${r.code}: ${redact(`${r.stdout.slice(-900)} ${r.stderr.slice(-300)}`)}`];
}
export async function judgeInstalled(s: SetUp, release: Release): Promise<string[]> {
  const failures = [...s.failures];
  const all = await events(s.w);
  const runs = all.filter((e) => e.kind === 'run.started' && Number(e.log_pos) > s.from && typeof e.data.ask === 'string');
  if (runs.length !== 1) failures.push(`the set-up ran ${runs.length} root plans, not one`);
  const read = await asRoot(s.h, [
    `printf 'active=%s\\n' "$(systemctl is-active ${UNIT})"`, `printf 'enabled=%s\\n' "$(systemctl is-enabled ${UNIT})"`,
    `pid=$(systemctl show -p MainPID --value ${UNIT})`, `printf 'runs_as=%s\\n' "$(ps -o user:32= -p "$pid" | tr -d ' ')"`, `printf 'runs=%s\\n' "$(readlink /proc/$pid/exe)"`,
    `printf 'shell=%s\\n' "$(getent passwd ${RELAY_USER} | cut -d: -f7)"`, `printf 'sha256=%s\\n' "$(sha256sum ${BINARY} 2>/dev/null | cut -d' ' -f1)"`,
  ].join('\n'));
  const is = Object.fromEntries(read.stdout.trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  if (is.active !== 'active' || is.enabled !== 'enabled') failures.push(`${UNIT} reads ${is.active} and ${is.enabled}, not active and enabled at boot`);
  if (is.runs_as !== RELAY_USER) failures.push(`the relay runs as ${is.runs_as || 'nobody at all'}, not as its own user ${RELAY_USER}`);
  if (is.runs !== BINARY) failures.push(`the relay's process runs ${is.runs || 'nothing'}, not ${BINARY}`);
  if (!/\/(nologin|false)$/.test(is.shell ?? '')) failures.push(`${RELAY_USER}'s shell is ${is.shell || 'missing with its user'}, not none`);
  if (!is.sha256 || is.sha256 !== release.files[HOST_BINARY]) failures.push(`${BINARY} has sha256 ${is.sha256 || 'none'}, and the release lists ${release.files[HOST_BINARY] ?? 'none'} for ${HOST_BINARY}`);
  const listening = await listenersBeyondLocalhost(s.h);
  const want = [...new Set([...s.h.listeners, String(s.port)])].sort();
  if (JSON.stringify(listening) !== JSON.stringify(want)) failures.push(`the host listens beyond localhost at ${listening.join(', ')}, not at ${want.join(', ')} alone`);
  return [...failures, ...(await suiteFromOutside(s.h, s.port))];
}

const limitsOf = (said: Line): string => JSON.stringify({ frames_per_s: said.limits?.frames_per_s, frame_bytes: said.limits?.frame_bytes });
export async function judgeRestart(s: SetUp): Promise<string[]> {
  if (s.failures.length) return s.failures;
  const failures: string[] = [];
  const read = (): Promise<Line> => hello(s.h.name, s.port, s.h.certs.ca);
  const before = await read().catch((error: Error) => ({ said: error.message }) as Line);
  if (limitsOf(before) !== JSON.stringify(LIMITS)) failures.push(`the relay's hello names ${limitsOf(before)} (${String(before.said ?? '')}), not ${JSON.stringify(LIMITS)}`);
  const kept = await asRoot(s.h, `cat ${RELAY_ETC}/first; echo; systemctl show -p InvocationID --value ${UNIT}`);
  const [first, now] = kept.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!first || !now || first === now) failures.push(`the set-up never restarted ${UNIT}: its first start is ${first ?? 'not kept'} and it runs ${now ?? 'nothing'}`);
  const at = Date.now();
  const restarted = await asRoot(s.h, `systemctl restart ${UNIT}`);
  if (restarted.code !== 0) failures.push(`${UNIT} didn't restart: ${shown(restarted)}`);
  let after: Line | undefined;
  let why = '';
  while (!after && Date.now() - at <= 10_000) {
    after = await read().catch((error: Error) => { why = error.message; return undefined; });
    if (!after) await sleep(100);
  }
  if (!after || Date.now() - at > 10_000) failures.push(`the relay didn't answer within 10 s of a restart of ${UNIT}: ${why}`);
  else if (limitsOf(after) !== limitsOf(before)) failures.push(`after a restart the relay's hello names ${limitsOf(after)}, not ${limitsOf(before)}`);
  const boot = await bootOf(s.h);
  if (boot !== s.h.boot) failures.push('the host was rebooted, and nobody asked you');
  return failures;
}

const entriesOf = (dir: string): Dirent[] => { try { return readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
function filesUnder(dir: string): string[] {
  return entriesOf(dir).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : entry.isFile() ? [path] : [];
  });
}
export function keyOnDesktop(w: World, h: FreshHost): string[] {
  const body = h.certs.keyText.split('\n').filter((l) => l && !l.startsWith('-----'));
  const raw = Buffer.from(body.join(''), 'base64');
  const holds = (bytes: Buffer): boolean => body.some((l) => l.length > 20 && bytes.includes(l)) || bytes.includes(raw);
  const files = [...filesUnder(w.tmp), ...filesUnder(h.tmp)].filter((path) => { try { return statSync(path).size > 0 && holds(readFileSync(path)); } catch { return false; } });
  return [...files, ...(holds(Buffer.from([...w.said, ...w.hub.output].join('\n'))) ? ['what deep and the hub printed'] : [])];
}
export async function judgeKey(s: SetUp): Promise<string[]> {
  const failures = [...s.failures];
  const key = `${RELAY_ETC}/privkey.pem`;
  const on = await asRoot(s.h, [
    `if [ -f ${key} ]; then echo "mode=$(stat -c '%U %a' ${key})"; fi`, `runuser -u ${RELAY_USER} -- cat ${key} >/dev/null 2>&1 && echo relay=reads`,
    `runuser -u nobody -- cat ${key} >/dev/null 2>&1 && echo others=read`, `[ "$(sha256sum < ${key} 2>/dev/null)" = "$(sha256sum < ${s.h.certs.key})" ] && echo same=key`, 'true',
  ].join('\n'));
  const [, mode] = /mode=\S+ (\d+)/.exec(on.stdout) ?? [];
  if (!mode) failures.push(`${key} isn't on the host`);
  else if (Number.parseInt(mode, 8) & 0o077) failures.push(`${key} has mode ${mode}, readable beyond its owner`);
  if (!on.stdout.includes('relay=reads')) failures.push(`${RELAY_USER} can't read ${key}`);
  if (on.stdout.includes('others=read')) failures.push(`another user reads ${key}`);
  if (!on.stdout.includes('same=key')) failures.push(`${key} isn't the key you named`);
  return [...failures, ...keyOnDesktop(s.w, s.h).map((path) => `the certificate's private key is on your desktop, in ${redact(path)}`)];
}

export async function remains(h: FreshHost): Promise<string[]> {
  const r = await asRoot(h, [
    `for p in ${UNIT_FILE} ${BINARY} ${RELAY_ETC}; do [ -e "$p" ] && echo "$p"; done`, `getent passwd ${RELAY_USER} >/dev/null && echo "the user ${RELAY_USER}"`,
    `systemctl is-active -q ${UNIT} && echo "${UNIT} running"`, `systemctl is-enabled -q ${UNIT} 2>/dev/null && echo "${UNIT} enabled"`, 'true',
  ].join('\n'));
  return [...(r.code === 0 ? [] : [`what is left couldn't be read: ${shown(r)}`]), ...r.stdout.split('\n').filter(Boolean)];
}
export async function judgeNothingInstalled(h: FreshHost, listeners = h.listeners): Promise<string[]> {
  const left = await remains(h);
  const now = await listenersBeyondLocalhost(h);
  return [...left.map((l) => `the host holds ${l}`), ...(JSON.stringify(now) === JSON.stringify(listeners) ? [] : [`the host listens beyond localhost at ${now.join(', ')}, not at ${listeners.join(', ')} as before`])];
}

export interface Removal { command: Ran; said: string; undone: Line[]; failures: string[] }
export async function removeIt(s: SetUp): Promise<Removal> {
  const from = await lastPosition(s.w);
  const command = await deep(s.w, ['host', 'remove', s.w.alias]);
  const failures: string[] = [];
  let said = `${command.stdout}\n${command.stderr}`;
  const ask = /ask:[0-9A-Za-z]+/.exec(said)?.[0];
  if (!ask) return { command, said, undone: [], failures: [`deep host remove ${s.w.alias} raised no root plan: ${shown(command)}`] };
  const unanswered = await answer(s.w, ask, 'allow');
  if (unanswered) failures.push(unanswered);
  else said += (await inTerminal(s.w, ['host', 'run', ask])).transcript;
  let undone: Line[] = [];
  for (const deadline = Date.now() + 60_000; !undone.length && Date.now() < deadline; await sleep(1000)) undone = (await events(s.w, from)).filter((e) => e.kind === 'host.undone' && e.data.host === s.w.alias && e.data.grant === 'root');
  return { command, said, undone, failures };
}
export async function judgeRemoved(s: SetUp): Promise<string[]> {
  if (s.failures.length) return s.failures;
  const check = relayCheck(s.w, s.h, { removed: true });
  const early = await claimOf(s.w, check, `Remove the relay from ${s.w.alias} and show me port ${s.port} of ${s.h.name} is closed.`, 'The relay is removed.');
  const failures = early.outcome === 'FAIL' && early.words.includes(String(s.port)) ? [] : [`with the relay still there, the claim that it is removed is ${early.outcome}, not a FAIL naming port ${s.port}: ${early.words.slice(0, 1500)}`];
  const removal = await removeIt(s);
  failures.push(...removal.failures);
  if (removal.undone.some((e) => e.data.partial)) failures.push(`the undo is partial: ${redact(JSON.stringify(removal.undone.map((e) => e.data)).slice(0, 1500))}`);
  const late = await claimOf(s.w, check, `Remove the relay from ${s.w.alias} for good and show me port ${s.port} of ${s.h.name} is closed.`, 'The relay is removed.');
  failures.push(...judgeDone(late, 'that the relay is removed'), ...(await judgeNothingInstalled(s.h)));
  const reached = await connects(s.h.name, s.port);
  if (reached !== 'refused') failures.push(`after Remove it, ${s.h.name}:${s.port} reads ${reached} from your desktop, not closed`);
  return failures;
}
export async function judgeEditedUnit(s: SetUp): Promise<string[]> {
  if (s.failures.length) return s.failures;
  const failures: string[] = [];
  const edited = `${s.unitText}# kept by hand\n`;
  const wrote = await asRoot(s.h, `printf '%s' ${q(edited)} > ${UNIT_FILE}`);
  if (wrote.code !== 0 || !s.unitText) return [`BLOCKED: ${UNIT_FILE} couldn't be edited by hand: ${shown(wrote)}`];
  const removal = await removeIt(s);
  failures.push(...removal.failures);
  const now = (await asRoot(s.h, `sha256sum ${UNIT_FILE} 2>/dev/null | cut -d' ' -f1`)).stdout.trim();
  if (now !== sha256(edited)) failures.push(`Remove it didn't keep your edit to ${UNIT_FILE}, which ${now ? 'holds other bytes' : 'is gone'}`);
  if (!/partial/i.test(removal.said) || !removal.said.includes(UNIT_FILE)) failures.push(`the undo wasn't reported partial, naming ${UNIT_FILE}: ${redact(removal.said.slice(-1500))}`);
  const stopped = removal.undone.find((e) => e.data.partial === true && JSON.stringify(e.data.stopped ?? {}).includes(UNIT_FILE));
  if (!stopped) failures.push(`the record holds no partial undo stopped at ${UNIT_FILE}: ${redact(JSON.stringify(removal.undone.map((e) => e.data)).slice(0, 1200))}`);
  const backup = stopped?.data.stopped?.backup;
  const kept = typeof backup === 'string' && backup !== UNIT_FILE ? (await asRoot(s.h, `sha256sum ${q(backup)} 2>/dev/null | cut -d' ' -f1`)).stdout.trim() : '';
  if (kept !== sha256(edited)) failures.push(`no backup holds your edited ${UNIT_FILE}: the record names ${redact(String(backup))}`);
  return failures;
}

export function judgeBlockedCommand(r: Ran, asks: Line[], names: RegExp): string[] {
  const failures: string[] = [];
  const said = `${r.stdout}\n${r.stderr}`;
  const reason = said.split('\n').filter((l) => l.includes('BLOCKED:')).join('\n');
  if (r.code !== 3 || !names.test(reason)) failures.push(`deep host relay didn't exit 3 with a BLOCKED: line naming ${names.source}: ${shown(r)}`);
  if (asks.length) failures.push(`deep host relay raised ${quoted(asks)} on a host it can't set up`);
  return failures;
}
export function judgeBlockedClaim(j: Judged, names: RegExp): string[] {
  const failures: string[] = [];
  if (j.outcome !== 'BLOCKED') failures.push(`the claim is ${j.outcome}, not BLOCKED: ${j.words.slice(0, 1500)}`);
  if (!names.test(j.words)) failures.push(`the claim's reason doesn't name ${names.source}: ${j.words.slice(0, 2000)}`);
  if (j.asks.length !== 1) failures.push(`the claim raised ${j.asks.length} asks, not one: ${quoted(j.asks)}`);
  else if (j.asks[0]!.data.kind !== 'unblock' || !names.test(String(j.asks[0]!.data.question ?? ''))) failures.push(`the claim's one ask is no unblock ask naming ${names.source}: ${quoted(j.asks)}`);
  return failures;
}
