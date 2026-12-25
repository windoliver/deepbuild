// `deep inbox`, `deep inbox answer` (#24) and `deep inbox undo` (#667): your open asks, your answer to one, and the
// undo of a default, through the hub's socket as the cli role. An answer or an undo counts only once the OS confirms
// you, which the hub asks for; run inside an agent's process tree, the command acts as that agent's session, and no
// agent answers.
import { call, notAnswered, UNDECIDED_CODES, withPrompt, type Reply } from './client.js';
import { write } from './write.js';
import { hubAddress, hubControl } from './paths.js';
import { asksNeedYou, databaseRead, hubDown, when } from './list.js';
import { elapsed } from './promises.js';
import { activePlant } from './plant.js';
import type { Row as ListRow } from './rows.js';
import { typed, visible } from './visible.js';
import { startOf } from './wire.js';

const USAGE = 'Usage: deep inbox [--json]\n       deep inbox answer <ask> [--rows <n,...>] [--] <option>\n       deep inbox hand-on <ask> <person> --why <line>\n       deep inbox undo <ask>\n       deep inbox save <offer>';
/** One line of output: an ask's, a plan's or a call's text comes from the record, so it prints through `visible` (#1510). */
const say = (line: string): void => void process.stdout.write(`${visible(line)}\n`);
/** Refusals of what you typed: nothing ran. */
const USAGE_CODES = new Set(['handle_syntax', 'not_found', 'enum']);

/** How far back `deep inbox` lists what was decided for you. */
const DAY_MS = 86_400_000;

interface Row { opens?: { kind: string; name?: string; command?: string }; ask: string; kind: string; session: string; status: string; outcome: string; closed_at?: number | null; age: number; question: string; options: string[]; plan?: { hash: string; steps: Step[] } | null; decision: string | null; answer?: string | null; folded?: string | null; routes?: string[]; handed?: { by: string; to: string; why: string; at: number }[]; next?: { to: string; at: number } | null; answered_by?: string | null }
/** A plan's step, as an authority ask shows it (#69). */
interface Step { does: string; changes: string[]; undo: string; cost: number }
/** A permission you said yes to in the terminal, offered back as a decision to save (#23). */
interface Offer { offer: string; session: string; command: string; scope: string }

/** `deep inbox [--json | answer <ask> <option> | undo <ask> | save <offer>]`: exit 0 listed or counted, 2 a usage error, 3 not decided, 1 refused otherwise. */
export async function inboxCommand(args: readonly string[], setUp: () => Promise<number> = async () => 0): Promise<number> {
  const json = args.length === 1 && args[0] === '--json';
  if (json) args = [];
  const answering = args[0] === 'answer';
  const undoing = args[0] === 'undo';
  const saving = args[0] === 'save';
  const handing = args[0] === 'hand-on';
  if (handing) args = args.length === 5 && args[3] === '--why' ? [args[0]!, args[1]!, args[2]!, args[4]!] : [];
  const at = answering ? args.indexOf('--rows') : -1;
  const rows = at > 0 && args[at - 1] !== '--' ? (args[at + 1] ?? '').split(',').map(Number) : undefined;
  if (rows) args = rows.every((n) => Number.isSafeInteger(n) && n > 0) ? args.filter((_, i) => i !== at && i !== at + 1) : [];
  // `--` before the option ends the flags, so an option that starts with `-` is read as typed (#2563).
  const ended = answering && args.length === 4 && args[2] === '--';
  if (ended) args = [args[0]!, args[1]!, args[3]!];
  // A flag where an ask or option goes is a usage error, never read as one (#19's exit table).
  if ((answering ? args.length !== 3 : handing ? args.length !== 4 : undoing || saving ? args.length !== 2 : args.length !== 0) || args.slice(1, ended ? 2 : handing ? 3 : undefined).some((a) => a.startsWith('-'))) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const stopped = await setUp();
  if (stopped) return stopped;
  let reply: Reply;
  /** When the hub stopped answering, for a list read from its database. */
  let down: number | undefined;
  try {
    const { path: socket, token } = hubControl();
    // Only an answer or an undo is judged by the peer check, so only they pay for the `ps` that names this process.
    const peer = answering || undoing || saving || handing ? { pid: process.pid, start: (await startOf(process.pid)) ?? '' } : undefined;
    reply = answering
      ? await withPrompt(() => write(socket, token, 'ask.answer', { ask: args[1], option: args[2], ...(rows ? { rows } : {}) }, peer))
      : undoing ? await withPrompt(() => write(socket, token, 'ask.undo', { ask: args[1] }, peer))
      : saving ? await withPrompt(() => write(socket, token, 'offer.save', { offer: args[1] }, peer))
      : handing ? await withPrompt(() => call(socket, token, 'ask.hand_on', { ask: args[1], to: args[2], why: args[3] }, peer))
      : await call(socket, token, 'inbox.read', {});
    // The open asks a page had no room for come on the pages after it, then the settled ones, newest first (#1576):
    // what was decided for you in the last day is read on while a page's oldest closed within it.
    for (let page = reply; !answering && !undoing && !saving && !handing && 'result' in page && typeof page.result.next === 'string' && ((page.result.asks as Row[]).at(-1)?.closed_at === null || Number((page.result.asks as Row[]).at(-1)?.closed_at) > Date.now() - DAY_MS);) {
      page = await call(socket, token, 'inbox.read', { page: page.result.next });
      if ('result' in page && 'result' in reply) {
        (reply.result.asks as Row[]).push(...(page.result.asks as Row[]));
        (reply.result.rows as ListRow[]).push(...(page.result.rows as ListRow[]));
      }
    }
  } catch (error) {
    // With the hub down the list reads its database, as deep does, and says so and since when (#2026).
    const read = answering || undoing || saving || handing ? undefined : await databaseRead(hubAddress().path, false).catch(() => undefined);
    if (!read) return notAnswered(error);
    down = read.down;
    reply = { result: { log_pos: read.log_pos, rows: read.rows.filter((r) => r.id.startsWith('ask:')), asks: [], offers: [] } };
  }
  if ('error' in reply) {
    process.stderr.write(`${reply.error.remediation}\n`);
    return USAGE_CODES.has(reply.error.code) ? 2 : UNDECIDED_CODES.has(reply.error.code) ? 3 : 1;
  }
  if (answering) {
    // A block's task (#85), a fold and an ask with no repo or session save no decision; the sentence says only what the record holds.
    if (reply.result.held === true) {
      const seconds = process.env.DEEP_HUB_PLANT === 'receipt-prints-ten' ? 10 : reply.result.hold_s;
      say(`${String(reply.result.ask)}: your yes is held, and its step that can't be undone ${typeof seconds === 'number' ? `starts in ${seconds} s` : 'starts after its hold'}; deep undo ${String(reply.result.ask)} withdraws it until then`);
      return 0;
    }
    if (reply.result.proves) {
      say(`${String(reply.result.ask)}: running ${String(reply.result.proves)} to confirm it; the question closes when that passes, and stays here with what's missing if it fails`);
      return 0;
    }
    say(`${String(reply.result.ask)} answered ${String(reply.result.answer)}${reply.result.scope === null ? '; no decision saved' : `, saved as a decision for ${String(reply.result.scope)}`}`);
    return 0;
  }
  if (undoing) {
    say(reply.result.withdrawn === true
      ? `${String(reply.result.ask)} is open again: your yes is withdrawn, and its step never started`
      : `${String(reply.result.ask)} is open again, its default undone; it now takes its default ${when(Number(reply.result.deadline))}`);
    return 0;
  }
  if (handing) {
    say(`${String(reply.result.ask)} is handed on to ${String(reply.result.to)}: it is theirs to answer now, with the deadline it had`);
    return 0;
  }
  if (saving) {
    say(`${String(reply.result.offer)} saved as ${String(reply.result.decision)}, a decision for ${String(reply.result.scope)}`);
    return 0;
  }
  // The open asks are the list's ask rows (#1463), in its order: each question first, then its default as the
  // notification says it, then its handle, last on its line; what the hub's inbox adds of an ask follows it.
  const asks = (reply.result.rows ?? []) as ListRow[];
  if (json) {
    process.stdout.write(`${JSON.stringify({ log_pos: reply.result.log_pos, rows: asks })}\n`);
    return down === undefined ? 0 : 3;
  }
  if (down !== undefined) say(hubDown(down));
  const extra = new Map((reply.result.asks as Row[]).map((r) => [r.ask, r]));
  // A folded ask shows inside the exception that holds it (#667), under the exception's lines, while that is listed.
  const listed = new Set(asks.map((a) => a.id));
  const inside = new Map<string, ListRow[]>();
  for (const a of asks) {
    const holder = extra.get(a.id)?.folded;
    if (holder && listed.has(holder)) inside.set(holder, [...(inside.get(holder) ?? []), a]);
  }
  const held = new Set([...inside.values()].flat().map((a) => a.id));
  /** An ask's question, its kind, its age and its default, then its handle: on its own line, or inside its exception. */
  const line = (a: ListRow): string => {
    // The planted wrong program leaves each ask's default out.
    const fallback = a.default !== undefined && a.default_at !== undefined && activePlant() !== 'inbox-no-default' ? `  If you don't answer: ${a.default}, ${when(a.default_at)}` : '';
    // Its kind, the session that raised it and its age (#24), between the question and the handle.
    const kind = extra.get(a.id)?.kind ?? a.why;
    const age = a.since === null ? '' : `  ${elapsed(Math.max(0, Date.now() - a.since))}`;
    return `${a.title}  ${kind}  ${a.project ?? 'no repo'}  ${a.session}${age}${fallback}  ${a.id}`;
  };
  for (const a of asks) {
    if (held.has(a.id)) continue;
    say(line(a));
    // Under it, the option IDs `deep inbox answer` takes (#2199), each with its label where that reads differently.
    // The planted wrong program prints the labels alone.
    const labels = activePlant() === 'inbox-labels-only';
    // Each ID as you type it back into a shell (#2563): quoted where it needs it, after `--` where it starts with `-`.
    if (a.actions.length) say(`    answer with ${a.actions.map((o) => (labels ? o.label : o.label.toLowerCase() === o.answer.toLowerCase() ? typed(o.answer) : `${typed(o.answer)} (${o.label})`)).join(', ')}`);
    for (const f of inside.get(a.id) ?? []) say(`    folded here: ${line(f)}`);
    const r = extra.get(a.id);
    if (!r) continue;
    for (const h of r.handed ?? []) say(`    handed on by ${h.by}: ${h.why}`);
    if (r.routes && r.routes.length > 1 && !r.handed?.length) say(`    ${r.routes[0]} had it first`);
    if (r.next) say(`    also goes to ${r.next.to} ${when(r.next.at)} if no one answers`);
    // Where a task sends you, from the trusted path alone (#84).
    if (r.opens) say(`    opens ${r.opens.kind === 'secret' ? `the entry field of ${r.opens.name ?? ''}` : r.opens.command ?? ''}`);
    // Before a yes with authority, what will happen: each step, what it changes, its undo and its cost (#69).
    if (!r.plan) continue;
    say(`    plan ${r.plan.hash.slice(0, 12)}: ${r.plan.steps.length} step${r.plan.steps.length === 1 ? '' : 's'}, ${r.plan.steps.filter((s) => s.undo === "can't undo").length} can't be undone`);
    for (const [i, s] of r.plan.steps.entries()) say(`    ${i + 1}. ${s.does}  changes ${s.changes.join(', ')}  undo: ${s.undo}  cost $${s.cost.toFixed(2)}`);
  }
  // What was decided for you in the last day (#27), each line led by its label so no reader takes it for an open ask.
  for (const r of (reply.result.asks as Row[]).filter((r) => r.outcome === 'decided_for_you' && r.age < DAY_MS)) {
    say(`decided for you  ${r.ask}  ${r.decision ?? ''}  ${r.session}  ${elapsed(r.age)}  ${r.question}  → ${r.answer ?? ''}${r.answered_by ? `, answered by ${r.answered_by}` : r.decision ? `  (deep undo ${r.decision})` : ''}`);
  }
  const sinceClosed = (r: Row): number => Date.now() - (r.closed_at ?? 0);
  for (const r of (reply.result.asks as Row[]).filter((r) => r.outcome === 'defaulted' && sinceClosed(r) < DAY_MS)) say(`decided for you  ${r.ask}  by its default  ${r.session}  ${elapsed(sinceClosed(r))}  ${r.question}  → ${r.answer ?? ''}  (deep undo ${r.ask})`);
  for (const r of (reply.result.asks as Row[]).filter((r) => r.outcome === 'handed' && sinceClosed(r) < DAY_MS)) say(`handed on  ${r.ask}  to ${r.handed?.at(-1)?.to ?? ''}  ${r.question}`);
  // What you said yes to in the terminal, offered back: one click saves it as a decision.
  for (const o of (reply.result.offers ?? []) as Offer[]) say(`${o.offer}  offered  ${o.session}  save \`${o.command}\` as a decision for ${o.scope}  (deep inbox save ${o.offer})`);
  for (const g of (reply.result.gateways ?? []) as { token_id: string; scope: string; expires_at: number }[]) say(`${g.token_id}  gateway token  ${g.scope}  expires ${when(g.expires_at)}  (deep gateway revoke ${g.token_id})`);
  // The one count, last, as deep and deep status end, in words that agree with it (#2026). Read from a database, it's
  // the count the hub last held, said under the line that says so; never "Nothing needs you" while the hub is down.
  // #2028's planted count adds the list's unread rows, as deep status reads them, to the asks.
  const count = asks.length + (down === undefined && activePlant() === 'inbox-adds-unread' ? await unreadRows() : 0);
  if (count) say(asksNeedYou(count));
  else if (down === undefined) say('Nothing needs you');
  return down === undefined ? 0 : 3;
}

/** The list's unread rows as deep status reads them, for #2028's planted count. */
async function unreadRows(): Promise<number> {
  const { path: socket, token } = hubControl();
  const reply = await call(socket, token, 'rows.read', {});
  return 'error' in reply ? 0 : ((reply.result.rows ?? []) as ListRow[]).filter((r) => r.unread).length;
}

/** `deep race <issue>` (#352): a race you start on an issue, from your own terminal; exit 0 started, 2 a usage error, 3 the hub unreached, 1 refused. */
export async function raceCommand(args: readonly string[]): Promise<number> {
  if (args.length !== 1 || !/^[1-9][0-9]*$/.test(args[0]!)) {
    process.stderr.write('Usage: deep race <issue number>\n');
    return 2;
  }
  let reply: Reply;
  try {
    const { path: socket, token } = hubControl();
    reply = await call(socket, token, 'race.start', { issue: Number(args[0]) }, { pid: process.pid, start: (await startOf(process.pid)) ?? '' });
  } catch (error) {
    return notAnswered(error);
  }
  if ('error' in reply) {
    process.stderr.write(`${reply.error.remediation}\n`);
    return UNDECIDED_CODES.has(reply.error.code) ? 3 : 1;
  }
  process.stdout.write(`A race on issue #${args[0]} started: its sessions settle on the first PASS.\n`);
  return 0;
}
