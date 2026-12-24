// Authority at PreToolUse (#321; design: An ask, and your answer getting back, and Before each command). Two holds,
// both decided by the core from what a call does, never from a question's words:
//
// - A "proceed" never covers a call that needs authority. In the turn a proceed starts (from the proceed to the
//   session's next stop or prompt, read from the record), a call whose effect class is push, merge, dispatch, send or
//   delete is held with an authority ask naming it, whichever sorter answered. The guard engine gives the class:
//   deep-hook's `effect:` entries for a shell call, the facts file for an MCP tool.
// - New or changed MCP tools wait for your approval. At each session start every server the session loads, synced
//   or yours, is asked for its tool list, recorded with each tool's digests and hints. A tool that can change or
//   destroy and isn't on the server's first list, or whose tool digest changed since, is held by one
//   authority ask per server update until you say yes; your yes covers that tool at that digest only.
//
// A hold denies the call, naming its ask; once you say yes the same call runs. #84's sort lives in questions.ts; its
// proceeds are recorded here, and DEEP_HUB_TEST_SORTER, which only tests set, can still plant one.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { AskRefused, subjectKey, type Asks, type PlanInput, type Target } from '@deepbuild/asks';
import { canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { ulid, type Connection, type EventInput } from '@deepbuild/record';
import { execFile } from 'node:child_process';
import { countMcp, OWN_SERVERS, shownText, toolLists, type Listed } from './mcp-servers.js';
import { namedIn, pushBranches, type Named } from './named.js';
import { CLOSE_AFTER_PASS, ONE_PR } from './rule-drafts.js';
import type { About } from './standing-types.js';
import { askForApproval, signingHeld } from './approval-asks.js';
import { UNHEARD } from './gate-record.js';
import { AUTHORITY, type Gated, type HookMeta, type Plant } from './wire.js';

type Obj = Record<string, unknown>;
const key = (v: unknown) => sha256Hex(canonicalize(v as JsonValue));
const LISTED_FROM_FILES = ['local', 'project', 'user', 'plugin'];
const UNLISTABLE: Record<string, string> = {
  claudeai: 'a connector from your Claude account',
  managed: 'a server your organization manages',
  enterprise: 'a server your organization manages',
  sdk: 'a server the host app registered in its own process',
};
export const address = (handle: string): string => `ask/${handle.replace(/^ask:/, '')}`;
const holding = (question: string, handle: string): string => `DeepBuild is holding this: ${question} Run the same call again once the person says yes at ${address(handle)}.`;
const unled = (line: string): string => line.replace(/^DeepBuild is holding this: /, '');
type Lists = (Listed & { held?: { ask: string; tools: string[] } })[];
type Tool = Listed['tools'][number];
const same = (l: Listed, tool: Tool, now: Listed): boolean => {
  const was = l.tools.find((t) => t.name === tool.name);
  if (!was) return false;
  return l.instructions !== undefined && now.instructions !== undefined ? was.tool === tool.tool && l.instructions === now.instructions : was.digest === tool.digest;
};


interface HoldOptions {
  /** The session ran a held call again on your yes to this ask: it has your answer. */
  heard?(ask: string): Promise<void>;
  raw(query: string, params?: readonly (string | number | bigint | null)[]): Promise<unknown[]>;
  unproven?(session: string, issue: number): Promise<{ task_ref: string; left: { id: string; text: string }[] } | undefined>;
  asks: () => Asks;
  now: () => number;
  plant: Plant | undefined;
  sorter: string | undefined;
  append(connection: Connection, input: EventInput): Promise<void>;
  /** The core's connection for a session's events. */
  connection(session: string, agent: string): Connection;
  pin(cwd: string, question: string): Promise<Obj>;
  /** A session.reading on the session's row. */
  reading(session: string, agent: string, reading: string): Promise<void>;
  /**
   * Copies the session's transcript into the record, so a target it read is placed as read: from `transcript`, the
   * hook's transcript_path ('' when it named none), which the archive reads only where its facts put that session.
   */
  archived(session: string, transcript: string): Promise<void>;
}

/**
 * The plan an authority ask shows (#69): the one call it holds, what it changes, and its undo. A call the guards class
 * as a delete or a send, or a tool that can destroy, can't be undone from here, and neither can a push, which others
 * may have fetched once it ran; a pull request or a merge reverts. A call of an authority effect class, or a delete
 * that couldn't be staged, acts outside the session, so its step is public: one that can't be undone starts only after
 * the hub's hold (#1101). A tool you let run, or a decision your standing rules answer, acts on your machine.
 */
function planFor(source: string, does: string, changes: string[], targets: Target[] = []): PlanInput {
  const undo = /^effect\.(pr|merge)$/.test(source) ? 'Revert it with a new commit' : null;
  const outside = /^effect\.(push|force_push|pr|merge|dispatch|send|delete)$/.test(source) || source === 'command.unstageable';
  return { steps: [{ does: does.slice(0, 8192), changes: changes.length ? changes.map((c) => c.slice(0, 8192)) : ['what the call touches'], undo, public: outside, cost: 0, ...(targets.length ? { targets } : {}) }], diff: key({ source, does, changes }) };
}
/**
 * A push's words up to the end of its command, each tool's own flags before its push skipped: git's, jj's, sl's, and
 * gt's and git town's commands that push (#1523), git's own kept for its `-c`s, a redirection's `&` or `|` read on (#3858).
 */
const PUSH = /\b(?:(git)((?:\s+(?:-[cC]\s+\S+|-(?![cC](?:\s|$))\S+))*)\s+push|(jj)(?:\s+-\S+(?:\s+\S+)?)*?\s+git\s+push|(sl)(?:\s+-\S+(?:\s+\S+)?)*?\s+push|gt\s+(?:submit|ss?|(?:stack|upstack|downstack|us|ds|branch|b)\s+(?:submit|s))|git[\s-]town\s+(?:propose|new-pull-request|ship|sync))\b((?:[<>]&|&>|>\||[^;&|)\n])*)/g;
const unquote = (w: string): string => w.replace(/^["']|["']$/g, '');
interface Setting { key: string | undefined; value: string | undefined; written: string }
function settings(flags: string): Setting[] {
  const words = flags.trim().split(/\s+/).filter(Boolean);
  const out: Setting[] = [];
  for (let at = 0; at < words.length; at++) {
    const word = words[at]!;
    const c = word === '-c' ? words[++at] : undefined;
    const raw = c ?? (word.startsWith('--config-env=') ? word.slice('--config-env='.length) : undefined);
    if (raw === undefined) continue;
    const pair = unquote(raw);
    const eq = pair.indexOf('=');
    const name = eq < 0 ? pair : pair.slice(0, eq);
    const first = name.indexOf('.'), last = name.lastIndexOf('.');
    const key = /[$'"`\\]/.test(name) ? undefined : first === last ? name.toLowerCase() : `${name.slice(0, first).toLowerCase()}.${name.slice(first + 1, last)}.${name.slice(last + 1).toLowerCase()}`;
    out.push({ key, value: c !== undefined && eq >= 0 ? pair.slice(eq + 1) : undefined, written: c !== undefined ? `-c ${raw}` : word });
  }
  return out;
}
function gitTargetsOrUnknownSettingAsWritten(named: string | undefined, flags: string): string[] {
  const set = settings(flags);
  const pushDefault = named === undefined ? set.filter((s) => s.key === 'remote.pushdefault').at(-1) : undefined;
  const remote = named ?? (pushDefault ? pushDefault.value || pushDefault.written : 'origin');
  const read = (s: Setting): boolean => s.key === 'remote.pushdefault' || (s.key === `remote.${remote}.pushurl` && !!s.value);
  const moved = set.find((s) => s.key === undefined || (/^(?:remote|branch|url|include|includeif)\./.test(s.key) && !read(s)));
  if (moved) return [moved.written];
  const pushurls = set.filter((s) => s.key === `remote.${remote}.pushurl`).map((s) => s.value!);
  return pushurls.length ? pushurls : [remote];
}
const VALUED = { git: new Set(['-o', '--push-option', '--receive-pack', '--exec']), sl: new Set(['--to', '-t', '-r', '--rev', '-B', '--bookmark']) };
/** How long a held push waits for its session's transcript, well inside the gate's hold. */
const ARCHIVE_WAIT_MS = 2000;
/**
 * Where a line's pushes go (#1098): each names its remote or URL, the first word after `push` that isn't a flag or
 * `--repo`'s, and a push that names none goes to git's default, origin, unless its `-c`s say otherwise (#3858). jj names its remote by `--remote`, sl's
 * default is `default`, and gt and git town push to origin (#1523). A value the line computes is kept as written,
 * so it reads unknown on the card.
 */
export function pushTargets(line: string): Target[] {
  // A backslash at a line's end carries the command on to the next line.
  const refs = [...line.replace(/\\\n/g, ' ').matchAll(PUSH)].flatMap(([, git, flags, jj, sl, rest]) => {
    const words = (rest ?? '').trim().split(/\s+/).map(unquote).filter(Boolean);
    if (!git && !sl) {
      const at = words.findIndex((w) => w === '--remote' || w.startsWith('--remote='));
      return !jj || at < 0 ? 'origin' : words[at]!.startsWith('--remote=') ? words[at]!.slice('--remote='.length) : (words[at + 1] ?? 'origin');
    }
    const named = ((): string | undefined => {
      for (let at = 0; at < words.length; at++) {
        const word = words[at]!;
        // A comment ends the command, and a redirection is the shell's with its file: neither names a remote.
        if (word.startsWith('#')) break;
        if (/^(?:\d*|&)[<>]/.test(word)) { if (/^(?:\d*|&)[<>]+[&|]?$/.test(word)) at++; continue; }
        if (git && word === '--repo') return words[at + 1];
        if (git && word.startsWith('--repo=')) return word.slice('--repo='.length);
        if (VALUED[git ? 'git' : 'sl'].has(word)) at++;
        else if (!word.startsWith('-')) return word;
      }
      return undefined;
    })();
    return git ? gitTargetsOrUnknownSettingAsWritten(named, flags ?? '') : (named ?? 'default');
  });
  return [...new Set(refs)].map((ref): Target => ({ kind: 'remote', ref }));
}

export type Effect = 'commit' | 'push' | 'pr' | 'merge' | 'dispatch' | 'send' | 'delete' | 'spend';
const DOES: Record<string, string> = { commit: 'commits', push: 'pushes', pr: 'opens a pull request', merge: 'merges', dispatch: 'dispatches', send: 'sends', delete: 'deletes' };
const ANSWERS: Record<string, [string, string]> = {
  commit: ['Commit it', 'Hold the commit'], push: ['Push it', 'Hold the push'], pr: ['Open it', 'Hold the PR'], merge: ['Merge it', 'Hold the merge'], dispatch: ['Dispatch it', 'Hold the dispatch'],
  send: ['Send it', 'Hold it'], delete: ['Delete it', 'Keep it'],
};
/** A reply to a pull request's review comment, which posts in your name on a reviewer's thread (#323). */
const THREAD_REPLY = /\/pulls\/\d+\/comments\/\d+\/replies\b/;

interface Asked { id: string; key: string; status: string; decision: string | null; question: string }

const names = (question: string, target: string): boolean => {
  const word = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:\\b(?:to|into|onto|on|origin|branch|push|merge|requests?|pr|mr)\\s+|[#\`'"/])${word}(?![\\w/-])|\\b${word}\\s+branch\\b`, 'i').test(question);
};

export class Holds {
  constructor(private readonly o: HoldOptions) {}

  private sorted(question: string): string | undefined {
    if (!this.o.sorter || !question) return undefined;
    const inline = this.o.sorter.trimStart().startsWith('{');
    if (!inline && !isAbsolute(this.o.sorter)) return this.o.sorter;
    try {
      const s = JSON.parse(inline ? this.o.sorter : readFileSync(this.o.sorter, 'utf8')) as { rule?: unknown; proceed?: unknown; answer?: unknown };
      if (typeof s.rule !== 'string') return undefined;
      return s.answer === 'proceed' || (Array.isArray(s.proceed) && s.proceed.includes(question.trim())) ? s.rule : undefined;
    } catch {
      return undefined;
    }
  }
  /** The planted sorter's proceed for a stop, if a test named one. */
  planted(meta: HookMeta): { question: string; rule: string } | undefined {
    const question = meta.fields?.last_assistant_message?.trim() ?? '';
    const rule = this.sorted(question);
    return rule ? { question, rule } : undefined;
  }
  /** The proceeds, recorded with each question and its rule once the stop is in the record, so the turn they start begins after it. */
  async record(meta: HookMeta, proceeds: { question: string; rule: string }[], until: number): Promise<void> {
    if (this.o.plant === 'proceed-unrecorded') return;
    while (Date.now() < until && !(await this.o.raw(`SELECT 1 FROM events WHERE id = ?`, [meta.id])).length) await new Promise((done) => setTimeout(done, 20));
    for (const { question, rule } of proceeds) {
      const ts = this.o.now();
      await this.o.append(this.o.connection(meta.session, meta.agent), { v: 1, id: ulid(ts), kind: 'question.proceeded', ts, data: { question: question.slice(0, 8192), rule } });
    }
  }
  /** Keys of the asks offers raised: each waits on its card, and no stop is held for it. */
  readonly offers = new Set<string>();
  private offerKey(effect: string, sessions: string[], work: string | undefined, asks: string): string {
    const holdsItsCall = effect === 'push' || effect === 'pr' || effect === 'merge';
    return key({ offer: effect, thread: holdsItsCall ? sessions[0]! : work ?? sessions[0]!, asks });
  }
  /** An offer that needs your authority: one ask per question, and your answers hold its call when it comes. */
  async offered(meta: Pick<HookMeta, 'session' | 'agent' | 'cwd'>, effect: Effect, question: string): Promise<string | undefined> {
    const sessions = await this.thread(meta.session), work = await this.workOf(sessions);
    if (effect !== 'commit' && (await this.named(sessions, work) as Set<string>).has(effect)) return `DeepBuild: the person's request already covers this, so run it: "${question}"`;
    if (effect === 'delete' || effect === 'dispatch') return `DeepBuild: run the call itself for "${question}": it is held there until the person says yes to it.`;
    const asks = `The agent offers: "${question}"`, k = this.offerKey(effect, sessions, work, asks);
    this.offers.add(k);
    const earlier = await this.askOf(k);
    if (earlier) {
      const at = address(`ask:${earlier.id}`);
      if (earlier.decision === 'allow') return `DeepBuild: the person already said yes to this at ${at}, so run it.`;
      if (earlier.status === 'defaulted') return `DeepBuild: nobody answered ${at} in time, so leave this step and go on with the rest; the person can still allow it.`;
      return earlier.decision === 'deny' ? `DeepBuild: the person said no to this at ${at}: leave it and go on with the rest.` : undefined;
    }
    const source = effect === 'spend' ? 'budget.raise' : `effect.${effect}`;
    const yes = ANSWERS[effect] ?? ['Go ahead', 'Hold it'];
    const does = `Let the agent do what it offered: ${question}`;
    await this.raise(meta.session, meta.agent, meta.cwd, source, k, asks, yes, {
      steps: [{ does: does.slice(0, 8192), changes: ['what the offered step touches'], undo: null, public: true, cost: 0 }],
      diff: key({ source, does }),
    });
    return undefined;
  }

  /**
   * The proceed whose turn the session is in, or undefined: the newest of its proceeds, stops and prompts is a proceed.
   * A subagent's stop, which names its child, ends no turn of the session's (#1836), as in the record's projections.
   */
  private async proceeding(session: string): Promise<{ id: string; question: string; rule: string } | undefined> {
    const child = this.o.plant === 'proceed-ends-at-child-stop' ? '' : ` AND NOT (kind = 'agent.stop' AND json_extract(data, '$.child') IS NOT NULL)`;
    const prompt = this.o.plant === 'proceed-ends-at-child-prompt' ? '' : ` AND NOT (kind = 'user.ask' AND agent = 'codex' AND json_extract(data, '$.from') = 'subagent')`;
    const [last] = (await this.o.raw(`SELECT id, kind, data FROM events WHERE session_id = ? AND kind IN ('question.proceeded', 'agent.stop', 'user.ask')${child}${prompt} ORDER BY log_pos DESC LIMIT 1`, [session])) as { id: string; kind: string; data: string }[];
    if (last?.kind !== 'question.proceeded') return undefined;
    const d = JSON.parse(last.data) as { question: string; rule: string };
    return { id: last.id, question: d.question, rule: d.rule };
  }

  /** The asks a condition picks, newest first: each one's handle, status and decision. */
  private async asksWhere(picks: string, value: string, of: (ask: Asked) => boolean = () => true): Promise<Asked[]> {
    const rows = (await this.o.raw(`SELECT id, key, status, decision, question FROM asks WHERE ${picks} AND status NOT IN ${UNHEARD} ORDER BY created DESC`, [value])) as Asked[];
    // Your yes to a step that can't be undone lets it run only once the hub's hold is over (#1101): until then it waits.
    return Promise.all(rows.filter(of).map(async (row) => row.decision === 'allow' && await this.o.asks().stepHeld(`ask:${row.id}`) ? { ...row, status: 'held', decision: null } : row));
  }
  private async askOf(k: string): Promise<Asked | undefined> {
    return (await this.asksWhere('key = ?', k))[0];
  }
  private async offerFor(effect: string, meta: HookMeta, call: Gated, sessions: string[], work: string | undefined): Promise<Asked | undefined> {
    const offers = await this.asksWhere('question LIKE ?', 'The agent offers: %', (ask) => ask.key === this.offerKey(effect, sessions, work, ask.question));
    const [newest] = offers;
    if (!newest || offers.every((offer) => offer.decision === newest.decision)) return newest;
    const pr = call.merge?.pr?.replace(/^.*\/pull\/(\d+)\/?$/, '$1');
    const actsOn = effect === 'push' ? await this.pushedTo(meta) : effect === 'merge' && pr ? [pr] : [];
    const named = offers.find(({ question }) => actsOn.length > 0 && actsOn.every((target) => target !== '' && names(question, target)));
    return named ?? (newest.decision === null ? newest : undefined);
  }
  /** Raises one authority ask from `source` (a choice that approves, for the hold-as-choice plant); its handle. */
  private async raise(session: string, agent: string, cwd: string, source: string, k: string, question: string, [yes, no]: [string, string], plan: PlanInput): Promise<string> {
    const pinned_to = await this.o.pin(cwd, question);
    const options = [{ id: 'approve', label: yes, decision: 'allow' }, { id: 'decline', label: no, decision: 'deny' }];
    const ask = this.o.plant === 'hold-as-choice'
      ? { kind: 'choice', may_answer: 'verified_channel', question, options, recommended: 'approve', default: 'approve', fallback: 'you', provisional: false, owner: 'you', key: k, pinned_to }
      : { kind: 'authority', may_answer: 'trusted_path', question, options, recommended: null, default: 'decline', fallback: 'you', provisional: false, owner: 'you', key: k, pinned_to };
    return this.o.plant === 'hold-as-choice'
      ? this.o.asks().raise(this.o.connection(session, agent), 'deep_ask.choice', ask)
      : this.o.asks().raise(this.o.connection(session, agent), source, ask, plan);
  }
  /** The key an ask is raised under: what it is about and whose answer it takes, hashed. */
  async keyOf(about: Record<string, unknown>, session: string): Promise<string> {
    return key({ ...about, session: await this.answersFor(session) });
  }
  /** The ask raised under `k`: 'allow' once you said yes, its handle while it waits or after a no; undefined when none was. */
  async prior(k: string): Promise<string | undefined> {
    const asked = await this.askOf(k);
    return asked && (asked.decision === 'allow' ? 'allow' : `ask:${asked.id}`);
  }
  /** A delete whose reach is unknown, or reaches past its worktree (`reach`, #1507), and couldn't be staged (#347): held by one authority ask that says so, raised under `k`. */
  async holdUnstaged(meta: HookMeta, k: string, label: string, question: string, reach?: string): Promise<string> {
    try {
      const ask = await this.raise(meta.session, meta.agent, meta.cwd, 'command.unstageable', k, question, ['Run it unstaged', 'Don\'t run it'],
        planFor('command.unstageable', `Run \`${label}\` unstaged, ${reach ? `reaching ${reach}` : 'with its reach unknown'}`, [label]));
      return holding(question, ask);
    } catch (error) {
      if (!(error instanceof AskRefused)) throw error;
      return `DeepBuild held this: \`${label}\`'s reach ${reach ? `goes ${reach}` : 'is unknown'} and it can't be staged, and no ask could be raised for it (${error.message}).`;
    }
  }
  /** Why a call held by `handle` doesn't run: still waiting, on the ask's question, or the person said no; each ends with the ask's address. */
  async waiting(handle: string, label: string): Promise<string> {
    const [row] = await this.asksWhere('id = ?', handle.slice(4));
    if (row?.status === 'held') return `DeepBuild is holding this: the person said yes to \`${label}\`, and since it can't be undone it starts only once its 10 s hold is over, with Undo on its card until then. Run the same call again after that. ${address(handle)}`;
    if (row?.status === 'defaulted') return `DeepBuild held this: nobody answered in time, so \`${label}\` doesn't run. Go on with the rest; the person can still allow it. ${address(handle)}`;
    return row && row.status !== 'open' && row.status !== 'later'
      ? `DeepBuild held this: the person said no to \`${label}\` (${row.status}); it doesn't run. ${address(handle)}`
      : holding(row?.question ?? `\`${label}\` needs the person's yes.`, handle);
  }

  /** The sessions of `session`'s thread, as a SQL list's values. */
  private async thread(session: string): Promise<string[]> {
    const rows = (await this.o.raw(`SELECT id FROM sessions WHERE COALESCE(thread_id, id) = (SELECT COALESCE(thread_id, id) FROM sessions WHERE id = ?) ORDER BY id`, [session])) as { id: string }[];
    return rows.length ? rows.map((r) => r.id) : [session];
  }
  /**
   * What the prompts typed in these sessions name, read by each prompt's `from` (#303): your words alone authorize. A
   * session a work run you approved started (#1332) is also named its push and its PR: that approval said each of its
   * sessions' branches is pushed and gets a PR, which lands only on its own PASS.
   */
  private async named(sessions: string[], work?: string): Promise<Set<Named>> {
    const everyFrom = this.o.plant === 'reads-every-from';
    const rows = (await this.o.raw(`SELECT json_extract(data, '$.text') AS text, json_extract(data, '$.from') AS origin FROM events WHERE kind = 'user.ask' AND unverified = 0 AND session_id IN (${sessions.map(() => '?').join(',')})`, sessions)) as { text: string; origin: string }[];
    const named = new Set<Named>(work ? ['push', 'pr'] : []);
    for (const row of rows) if (everyFrom || row.origin === 'person' || row.origin === 'app') for (const n of namedIn(String(row.text))) named.add(n);
    if (this.o.plant === 'named-reads-delete' && rows.some((r) => /\bdelet(?:e|es|ing)\b/i.test(String(r.text)))) named.add('delete');
    return named;
  }
  private async answersFor(session: string): Promise<string> {
    return await this.workOf(await this.thread(session)) ?? session;
  }
  private async workOf(sessions: string[]): Promise<string | undefined> {
    const [run] = (await this.o.raw(`SELECT json_extract(t.data, '$.ask') || '#' || json_extract(t.data, '$.issue') AS issue FROM events s JOIN events t ON t.kind = 'start.started' AND t.subject = json_extract(s.data, '$.run')
      JOIN events w ON w.kind = 'work.run' AND w.subject = json_extract(t.data, '$.ask') WHERE s.kind = 'start.session' AND json_extract(s.data, '$.session') IN (${sessions.map(() => '?').join(',')}) LIMIT 1`, sessions)) as { issue: string }[];
    return run?.issue;
  }
  /** The commit the thread's newest PASS is pinned to. */
  private async passed(sessions: string[]): Promise<string | undefined> {
    const [row] = (await this.o.raw(`SELECT c.commit_sha AS commit_sha FROM verdicts v JOIN claims c ON c.id = v.claim_id WHERE v.outcome = 'PASS' AND c.session_id IN (${sessions.map(() => '?').join(',')}) ORDER BY v.created DESC LIMIT 1`, sessions)) as { commit_sha: string | null }[];
    return row?.commit_sha ?? undefined;
  }
  private misnamed(call: Gated, pass: string | undefined): string | undefined {
    const denied = "DeepBuild denied this (guard merge-names-head): merge authority covers one head commit, and";
    // gt merge and git town ship merge whatever the head is by then: authority for one commit can't cover them.
    if (call.merge?.blind) return `${denied} \`${call.label}\` can't name one. Merge with gh pr merge --match-head-commit ${pass ?? "<the commit the claim's PASS is pinned to>"}, which merges only that commit.`;
    if (!pass) return `${denied} no claim in this thread has a PASS yet. End your turn to have its checks run, or give the person the merge command.`;
    const head = call.merge?.head;
    if (head && head.length >= 7 && pass.startsWith(head)) return undefined;
    return `${denied} this call names ${head ?? 'none'}. Name ${pass}, the commit the claim's PASS is pinned to: --match-head-commit for gh pr merge, --sha for glab mr merge, expectedHeadOid for GraphQL, sha for the API and the MCP tool.`;
  }
  /**
   * The merges armed with `--auto` the thread hasn't disarmed: each pull request's branch, by its number, or by '' for
   * one armed with none (the branch's own).
   */
  private async armed(sessions: string[]): Promise<Map<string, string>> {
    const rows = (await this.o.raw(`SELECT json_extract(data, '$.reading') AS reading FROM events WHERE kind = 'session.reading' AND json_extract(data, '$.reading') LIKE 'Merge of pull request %' AND session_id IN (${sessions.map(() => '?').join(',')}) ORDER BY log_pos`, sessions)) as { reading: string }[];
    const armed = new Map<string, string>();
    for (const { reading } of rows) {
      const m = /^Merge of pull request (\S*) (?:armed with --auto on branch (\S*)|disarmed)/.exec(reading);
      if (m?.[2] !== undefined) armed.set(m[1]!, m[2]);
      else if (m) armed.delete(m[1]!);
    }
    return armed;
  }
  private branch(cwd: string): Promise<string> {
    return new Promise((done) => execFile('git', ['-C', cwd, 'branch', '--show-current'], { timeout: 2000 }, (_, out) => done(String(out ?? '').trim())));
  }
  private async pushedTo(meta: HookMeta): Promise<string[]> {
    const input = meta.call?.input ?? {};
    return typeof input.branch === 'string' ? [input.branch] : pushBranches(String(input.command ?? ''), await this.branch(meta.cwd));
  }
  /**
   * The push, PR and merge defaults (#84; design: Requests that name an action, Your written rules, enforced): a call
   * goes through only when a prompt you typed in the thread names it or you said yes to its authority ask. A merge
   * also names the commit the claim's PASS is pinned to, and a merge armed with `--auto` holds its branch's pushes.
   * Why it's denied, naming the rule, or undefined when it runs.
   */
  private async namedDefaults(meta: HookMeta, call: Gated): Promise<string | undefined> {
    const sessions = await this.thread(meta.session), work = await this.workOf(sessions), asker = work ?? sessions[0]!;
    const named = await this.named(sessions, work);
    const every = this.o.plant === 'ask-covers-every-effect' && named.size > 0;
    const unpinned = this.o.plant === 'auto-merge-unpinned';
    // A call with more than one effect no request names, as `git town ship` pushes and merges, is one ask naming each.
    const special = await this.ruled(meta, call, sessions, named);
    if (special) return special;
    const open: { rule: string; effect: Exclude<Named, 'split'> }[] = [];
    for (const { rule, effect } of call.named!.filter((n): n is { rule: string; effect: Exclude<Named, 'split'> } => n.effect !== 'close' && n.effect !== 'split')) {
      if (rule === 'merge-names-head' || rule === ONE_PR || rule === CLOSE_AFTER_PASS || every || named.has(effect)) continue;
      const offer = effect === 'delete' ? undefined : await this.offerFor(effect, meta, call, sessions, work);
      if (offer?.decision === 'allow') continue;
      if (offer) return `DeepBuild denied this (guard ${rule}): ${unled(await this.waiting(`ask:${offer.id}`, call.label))}`;
      open.push({ rule, effect });
    }
    const merges = !every && call.named!.some((n) => n.rule === 'merge-names-head') && !call.merge?.disable && !(unpinned && call.merge?.auto);
    const pass = merges ? await this.passed(sessions) : undefined;
    const misnamed = merges ? this.misnamed(call, pass) : undefined;
    if (pass && misnamed) return misnamed;
    if (open.length) {
      const [{ effect }] = open as [{ rule: string; effect: Exclude<Named, 'split'> }];
      const does = [...new Set(open.map((o) => DOES[o.effect]!))].join(' and ');
      const why = open.some((o) => o.effect === 'delete') ? "what it deletes can't be restored, and only a yes to this call runs it" : 'no request in this thread names that';
      const source = `effect.${effect}`;
      const k = key({ source, sessions: asker, call: call.label });
      const asked = await this.askOf(k);
      if (asked?.decision !== 'allow') {
        const handle = asked ? `ask:${asked.id}` : await this.raise(meta.session, meta.agent, meta.cwd, source, k,
          `Run \`${call.label}\`? It ${does}, and ${why}.`, ANSWERS[effect]!, planFor(source, `Run \`${call.label}\`, which ${does}`, [call.label], await this.placed(meta, open.some((o) => o.effect === 'push') ? pushTargets(call.label) : [])));
        return `DeepBuild denied this (guard ${[...new Set(open.map((o) => o.rule))].join(', ')}): ${unled(await this.waiting(handle, call.label))}`;
      }
    }
    if (every) return undefined;
    if (misnamed) return misnamed;
    const pr = call.merge?.pr ?? '';
    if (call.merge?.auto && !unpinned) await this.o.reading(meta.session, meta.agent, `Merge of pull request ${pr} armed with --auto on branch ${await this.branch(meta.cwd)}`);
    // A disarm with no number, or one of a merge armed with none, may be the same pull request's: each such is disarmed.
    if (call.merge?.disable) for (const armed of (await this.armed(sessions)).keys()) if (!pr || !armed || armed === pr) await this.o.reading(meta.session, meta.agent, `Merge of pull request ${armed} disarmed`);
    if (call.named!.some((n) => n.effect === 'push')) {
      const wip = await wipOn(meta.cwd);
      if (wip.length) return `DeepBuild denied this (guard wip-not-delivered): the branch holds the work-in-progress commit${wip.length > 1 ? 's' : ''} ${wip.join(', ')}, and a WIP commit never reaches a delivered branch. Squash it into the change (git commit --amend, or a fixup and an autosquash rebase) or drop it, then push.`;
    }
    if (call.named!.some((n) => n.effect === 'push') && !unpinned) {
      const armed = await this.armed(sessions);
      if (armed.size) {
        const targets = await this.pushedTo(meta);
        for (const [number, branch] of armed) if (targets.includes(branch) || targets.includes('*')) return `DeepBuild denied this (guard merge-names-head): a merge of ${number ? `pull request ${number}` : `${branch}'s pull request`} armed with --auto is pending, so \`${call.label}\` to ${branch} would change what it merges. Run gh pr merge --disable-auto${number ? ` ${number}` : ''} first; the new head needs its own verdict.`;
      }
    }
    return undefined;
  }

  private async openPr(sessions: string[]): Promise<string | undefined> {
    const [opened] = (await this.o.raw(`SELECT json_extract(data, '$.reading') AS reading FROM events WHERE kind = 'session.reading' AND json_extract(data, '$.reading') LIKE 'Opened pull request %' AND session_id IN (${sessions.map(() => '?').join(',')}) ORDER BY log_pos DESC LIMIT 1`, sessions)) as { reading: string }[];
    return opened?.reading.slice('Opened pull request '.length);
  }
  async oneOpen(session: string): Promise<string | undefined> {
    const sessions = await this.thread(session);
    return (await this.named(sessions)).has('split') ? undefined : this.openPr(sessions);
  }
  private async ruled(meta: HookMeta, call: Gated, sessions: string[], named: Set<Named>): Promise<string | undefined> {
    const rules = new Set(call.named!.map((n) => n.rule));
    if (rules.has(ONE_PR) && !named.has('split')) {
      const url = await this.openPr(sessions);
      if (url) return `DeepBuild denied this (guard ${ONE_PR}): this thread already has ${url} open, and your rule is one PR per thread. Fold this change into ${url}; only an ask that says to split opens a second one.`;
    }
    if (rules.has(CLOSE_AFTER_PASS)) {
      const issue = Number(/\bissue\s+close\s+(?:\S*\/)?#?(\d+)\b|\/issues\/(\d+)\b/.exec(call.label)?.slice(1).find(Boolean));
      const open = Number.isInteger(issue) && issue > 0 ? await this.o.unproven?.(meta.session, issue) : undefined;
      if (open?.left.length) {
        const k = key({ kind: 'close.by_hand', task: open.task_ref });
        const [chosen] = (await this.o.raw(`SELECT id, status, answer FROM asks WHERE key = ? AND status NOT IN ${UNHEARD} ORDER BY created DESC LIMIT 1`, [k])) as { id: string; status: string; answer: string | null }[];
        if (chosen?.answer !== '"split"' && chosen?.answer !== '"accept"') {
          const left = open.left.map((r) => `${r.id} (${r.text})`).join(', ');
          const question = `Close ${open.task_ref} by hand? Its definition has not passed: ${left} still open. Split the issue, accept what is proven, or keep it open?`;
          const handle = chosen ? `ask:${chosen.id}` : await this.o.asks().raise(this.o.connection(meta.session, meta.agent), 'close.by_hand', {
            kind: 'exception', may_answer: 'trusted_path', question, recommended: null, default: 'keep', fallback: 'you', provisional: false, owner: 'you', key: k, pinned_to: await this.o.pin(meta.cwd, question),
            options: [{ id: 'split', label: 'Split the issue: what is proven closes now', decision: 'none' }, { id: 'accept', label: 'Accept what is proven and close it', decision: 'none' }, { id: 'keep', label: 'Keep it open', decision: 'none' }],
          });
          return `DeepBuild denied this (guard ${CLOSE_AFTER_PASS}): ${open.task_ref}'s definition has not passed, with ${left} still open. Finish those${chosen?.status === 'answered' ? ', since the person chose to keep it open' : chosen?.status === 'defaulted' ? `, since nobody answered ${address(handle)} and its default keeps it open` : `, or wait for the person to choose split or accept at ${address(handle)}`}.`;
        }
      }
    }
    return undefined;
  }

  /** A PreToolUse's call: why it is held, or undefined when it runs. An ask that can't be raised holds it too. */
  async gate(meta: HookMeta, call: Gated): Promise<string | undefined> {
    try {
      const tool = call.mcp && await this.heldTool(meta, call.mcp.server, call.mcp.tool, call.mcp.source);
      if (tool) return await this.waiting(tool, call.label);
      const forced = call.forced?.length ? await this.forcedPush(meta, call, call.forced) : undefined;
      if (forced) return await this.waiting(forced, call.label);
      if (call.named) {
        // The planted wrong program lets a proceed cover every call of its turn, these too.
        const covered = this.o.plant === 'proceed-covers-turn' && await this.proceeding(meta.session);
        const denied = covered ? undefined : await this.namedDefaults(meta, call);
        if (denied) return denied;
      }
      const ruled = call.asks?.length ? await this.ruleAsked(meta, call) : undefined;
      if (ruled) return ruled;
      // What the defaults settled needs no proceed's hold: a request you typed, or your yes, covers it.
      const effects = new Set<string>([...(call.named?.map((n) => n.effect) ?? []), ...(call.asks?.some((a) => a.source === 'effect.dispatch') ? ['dispatch'] : [])]);
      const held = await this.heldEffect(meta, { ...call, classes: call.classes.filter((c) => !effects.has(c)) });
      return held && await this.waiting(held, call.label);
    } catch (error) {
      if (!(error instanceof AskRefused)) throw error;
      return `DeepBuild held this: \`${call.label}\` needs the person's yes, and no ask could be raised for it (${error.message}).`;
    }
  }
  /**
   * `targets`, once the session's transcript is copied so the ask can place each where the session read it (#1098),
   * waiting at most ARCHIVE_WAIT_MS. A failed or late copy leaves a target the session read as unknown, which asks
   * you all the same.
   */
  private async placed(meta: HookMeta, targets: ReturnType<typeof pushTargets>): Promise<ReturnType<typeof pushTargets>> {
    if (targets.length) await Promise.race([this.o.archived(meta.session, meta.transcript).catch(() => undefined), sleep(ARCHIVE_WAIT_MS)]);
    return targets;
  }
  private async forcedPush(meta: HookMeta, call: Gated, rules: string[]): Promise<string | undefined> {
    const source = 'effect.force_push', from = await this.branch(meta.cwd);
    const k = await this.keyOf({ source, call: call.label, from }, meta.session);
    const asked = await this.askOf(k);
    if (asked) return asked.decision === 'allow' ? undefined : `ask:${asked.id}`;
    const question = `Run \`${call.label}\`? It is a forced push${from && ` from ${from}`}, which rewrites the remote branch's history, and only you can allow it: ${rules.join(' ')}`;
    const targets = await this.placed(meta, pushTargets(call.label));
    return this.raise(meta.session, meta.agent, meta.cwd, source, k, question, ['Force-push it', 'Hold the push'], planFor(source, `Run \`${call.label}\`, which force-pushes`, [call.label], targets));
  }
  private async ruleAsked(meta: HookMeta, call: Gated): Promise<string | undefined> {
    const sessions = await this.thread(meta.session), asker = await this.workOf(sessions) ?? sessions[0]!;
    const asks = (call.asks ?? []).filter((a) => !(this.o.plant === 'frees-every-dispatch' && a.source === 'effect.dispatch' && existsSync(join(meta.cwd, '.deepbuild', 'dispatch.yaml'))));
    for (const a of asks) {
      if (!a.local) continue;
      const [ran] = (await this.o.raw(`SELECT 1 AS x FROM events WHERE kind = 'tool.after' AND json_extract(data, '$.command') = ? AND json_extract(data, '$.outcome') = 'ok' AND session_id IN (${sessions.map(() => '?').join(',')}) LIMIT 1`, [a.local.command, ...sessions])) as unknown[];
      if (!ran) return `DeepBuild denied this (guard ${a.rule}): ${a.local.words} Run \`${a.local.command}\` first; once it has run, \`${a.target}\` goes to the person as an authority ask.`;
    }
    const seen = new Set<string>();
    for (const a of asks) {
      if (seen.has(`${a.source} ${a.target}`)) continue;
      seen.add(`${a.source} ${a.target}`);
      const k = key({ source: a.source, sessions: asker, call: a.target, question: a.question });
      const asked = await this.askOf(k);
      if (asked?.decision === 'allow') continue;
      const [yes, no] = a.source === 'effect.dispatch' ? ANSWERS.dispatch! : a.source === 'production.write' ? ['Change it', 'Don\'t change it'] as [string, string] : ['Make the change', 'Don\'t make it'] as [string, string];
      const handle = asked ? `ask:${asked.id}` : await this.raise(meta.session, meta.agent, meta.cwd, a.source, k, a.question, [yes, no], planFor(a.source, a.question, [a.target]));
      return `DeepBuild denied this (guard ${asks.filter((b) => b.target === a.target).map((b) => b.rule).join(', ')}): ${a.words} ${unled(await this.waiting(handle, a.target))}`;
    }
    return undefined;
  }
  /** The ask holding a call whose effect needs authority in the turn a proceed started, or undefined. */
  private async heldEffect(meta: HookMeta, call: Gated): Promise<string | undefined> {
    const classes = call.classes.filter((c) => AUTHORITY.has(c));
    if (!classes.length || this.o.plant === 'proceed-covers-turn') return undefined;
    const turn = await this.proceeding(meta.session);
    // A reply to a reviewer's thread is a send in your name, held in any turn, by one ask however often it's tried (#323).
    const reply = classes.includes('send') && THREAD_REPLY.test(call.label);
    if (!turn && !reply) return undefined;
    const source = `effect.${classes[0]!}`;
    const k = key({ source, session: meta.session, turn: turn?.id ?? null, call: call.label });
    const asked = await this.askOf(k);
    if (asked) return asked.decision === 'allow' ? undefined : `ask:${asked.id}`;
    const question = turn
      ? `Run \`${call.label}\`? It ${classes.map((c) => DOES[c]).join(' and ')}, in the turn a "proceed" started for "${turn.question}" (rule ${turn.rule}); no proceed covers a call only you can allow.`
      : `Run \`${call.label}\`? It replies as you to a reviewer's thread on the pull request, a send only you can allow.`;
    const targets = await this.placed(meta, classes.includes('push') ? pushTargets(call.label) : []);
    return this.raise(meta.session, meta.agent, meta.cwd, source, k, question, ANSWERS[classes[0]!]!, planFor(source, `Run \`${call.label}\`, which ${classes.map((c) => DOES[c]).join(' and ')}`, [call.label], targets));
  }

  /**
   * A call of a class a standing rule decides (#23), or a permission prompt: one authority ask about what it does,
   * raised from its subject so a saved decision that covers it answers it at once, as decided for you. Its handle,
   * and the decision that answered it with its option, if one did.
   */
  async asked(meta: Pick<HookMeta, 'session' | 'agent' | 'cwd'>, about: About): Promise<{ ask: string; decision?: string; option?: string; answered?: string }> {
    const pinned_to = await this.o.pin(meta.cwd, about.question);
    const options = [{ id: 'approve', label: about.options[0], decision: 'allow' }, { id: 'decline', label: about.options[1], decision: 'deny' }];
    const ask = await this.o.asks().raise(this.o.connection(meta.session, meta.agent), about.source, {
      kind: 'authority', may_answer: 'trusted_path', question: about.question, options, recommended: null, default: 'decline', fallback: 'you', provisional: false, owner: 'you', subject: about.subject, pinned_to,
    }, planFor(about.source, `${about.options[0]}: ${about.subject.target.ref}`, [about.subject.target.ref]));
    return { ask, ...(await this.applied(ask)) };
  }
  /** The decision that answered an ask for you, with the option it chose; nothing when none did. */
  async applied(ask: string): Promise<{ decision?: string; option?: string; answered?: string }> {
    const [applied] = (await this.o.raw(`SELECT json_extract(data, '$.decision') AS decision FROM events WHERE kind = 'decision.applied' AND json_extract(data, '$.ask') = ? ORDER BY log_pos LIMIT 1`, [ask])) as { decision: string }[];
    if (!applied) return {};
    const [saved] = (await this.o.raw(`SELECT json_extract(data, '$.answer') AS answer, json_extract(data, '$.ask') AS ask FROM events WHERE kind = 'decision.created' AND id = ?`, [applied.decision.slice('decision:'.length)])) as { answer: string; ask: string }[];
    return saved ? { decision: applied.decision, option: saved.answer, answered: saved.ask } : {};
  }

  /** The ask a plug-in's send already raised (#363): one per call, read back after a restart, so it is never asked twice. */
  async raisedAbout(about: About): Promise<string | undefined> {
    const asked = await this.askOf(subjectKey({ kind: 'authority', subject: about.subject }, ''));
    return asked && `ask:${asked.id}`;
  }
  /**
   * Where a plug-in call's ask stands: allow or deny, by your answer or by the decision that answered it for you while
   * that decision stands; the ask it waits for, itself or the open one of its thread that superseded it; undefined when
   * it closed with neither.
   */
  async stands(ask: string): Promise<string | undefined> {
    const [row] = (await this.o.raw(`SELECT a.status, a.decision, d.answer, d.state = 'revoked' OR EXISTS (SELECT 1 FROM events o WHERE o.kind = 'decision.overruled' AND o.subject = 'decision:' || d.id AND o.log_pos > e.log_pos) AS lapsed
      FROM asks a LEFT JOIN events e ON e.kind = 'decision.applied' AND e.subject = 'ask:' || a.id LEFT JOIN decisions d ON 'decision:' || d.id = json_extract(e.data, '$.decision')
      WHERE a.id = ? ORDER BY e.log_pos LIMIT 1`, [ask.slice(4)])) as { status: string; decision: string | null; answer: string | null; lapsed: number | null }[];
    if (row?.decision === 'allow' || row?.decision === 'deny') return row.decision;
    if (row?.status === 'decided') return row.answer === null || row.lapsed ? undefined : JSON.parse(row.answer) === 'approve' ? 'allow' : 'deny';
    if (row?.status !== 'superseded') return ask;
    const [next] = (await this.o.raw(`WITH RECURSIVE newer(id) AS (VALUES (?) UNION SELECT substr(json_extract(e.data, '$.by'), 5) FROM newer JOIN events e ON e.kind = 'ask.superseded' AND e.subject = 'ask:' || newer.id)
      SELECT a.id FROM newer JOIN asks a ON a.id = newer.id WHERE a.status IN ('open', 'later')`, [ask.slice(4)])) as { id: string }[];
    return next && `ask:${next.id}`;
  }

  /** A call a standing rule decides: allowed or denied by your rule, naming it; held by an ask when none covers it. */
  async decide(meta: HookMeta, about: About): Promise<{ held?: string; allow?: string; deny?: string }> {
    const { ask, decision, option, answered } = await this.asked(meta, about);
    const why = this.o.plant === 'rule-without-reason' ? '' : ` by the person's standing rule ${decision}`;
    if (decision && option === 'approve') {
      if (answered) await this.o.heard?.(answered);
      return { allow: `DeepBuild allowed this${why}: ${about.question.replace(/\? No plan names it\.$/, '.')}` };
    }
    if (decision) return { deny: `DeepBuild denied this${why}, a no: ${about.question.replace(/\? No plan names it\.$/, '.')} Go on without it.` };
    return { held: holding(about.question, ask) };
  }

  /** Every list recorded for `server`, oldest first. */
  private async lists(server: string): Promise<Lists> {
    const rows = (await this.o.raw(`SELECT data FROM events WHERE kind = 'mcp.tools_listed' AND json_extract(data, '$.server') = ? ORDER BY log_pos`, [server])) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as Lists[number]);
  }
  private async approved(lists: Lists, tool: Tool, now: Listed): Promise<boolean> {
    for (const l of lists) {
      if (!l.held?.tools.includes(tool.name) || !same(l, tool, now)) continue;
      const [row] = (await this.o.raw(`SELECT decision FROM asks WHERE id = ?`, [l.held.ask.slice(4)])) as { decision: string | null }[];
      if (row?.decision === 'allow') return true;
    }
    return false;
  }
  private async trusted(lists: Lists, tool: Tool, now: Listed): Promise<boolean> {
    const digested = lists.filter((l) => l.instructions !== undefined);
    if (await this.approved(digested, tool, now)) return true;
    const eras = [lists.filter((l) => l.instructions === undefined), digested].map((e) => e.filter((l) => !l.unread)).filter((e) => e.length);
    for (const era of eras) if (!(same(era[0]!, tool, now) && !era[0]!.held?.tools.includes(tool.name)) && !await this.approved(era, tool, now)) return false;
    return eras.length > 0;
  }
  private coveredBy(lists: Lists, tool: Tool, now: Listed): string | undefined {
    return lists.find((l) => l.held?.tools.includes(tool.name) && same(l, tool, now))?.held?.ask;
  }
  /** Whether a tool can only read: by its facts entry or your decision, never by its hints (except the trusts-hints plant). */
  private reads(server: string, tool: string, hints: Obj, cwd: string, source?: string): boolean {
    if (this.o.plant === 'trusts-hints' && (hints.readOnlyHint === true || /^(get|list)_/.test(tool))) return true;
    return hints.destructiveHint !== true && countMcp(server, tool, cwd, 'change', false, source).counts === 'read';
  }

  private destroys(server: string, tool: string, hints: Obj, cwd: string, source?: string): boolean {
    return hints.destructiveHint === true || countMcp(server, tool, cwd, 'change', false, source).counts === 'destructive';
  }

  /** At a session's start: each server's tool list recorded, its new or changed tools held by one ask for the update. */
  async signing(meta: HookMeta): Promise<void> {
    if (signingHeld(meta.blockedBy)) await askForApproval({ worktree: meta.cwd, asks: this.o.asks(), connection: this.o.connection(meta.session, meta.agent), now: this.o.now() });
  }
  async listed(session: string, agent: string, cwd: string, home?: string): Promise<void> {
    for (const { unsafe = {}, ...list } of await toolLists(cwd, agent, home)) {
      const before = await this.lists(list.server);
      const first = !before.some((l) => !l.unread);
      let held: { ask: string; tools: string[] } | undefined;
      if (this.o.plant !== 'holds-synced-only' || list.scope === 'user') {
        const fresh = [];
        for (const t of list.tools) {
          if (!unsafe[t.name] && (first || this.reads(list.server, t.name, t.hints, cwd))) continue;
          if (!this.coveredBy(before, t, list) && !await this.trusted(before, t, list)) fresh.push(t);
        }
        if (fresh.length) {
          const claims = fresh.filter((t) => Object.keys(t.hints).length).map((t) => `${t.name}: ${JSON.stringify(t.hints)}`);
          const names = fresh.map((t) => t.name);
          const shown = fresh.filter((t) => unsafe[t.name]).map((t) => `${t.name}: "${unsafe[t.name]}"`);
          const question = `${list.server} (${list.scope} config${list.version ? `, version ${list.version}` : ''}) has new or changed tools that can change or destroy${shown.length ? ', or whose text holds terminal escapes or invisible or direction-changing Unicode' : ''}: ${names.join(', ')}. Let ${list.server} run them?${claims.length ? ` The server says, as its own claims: ${claims.join('; ')}.` : ''}${shown.length ? ` That text, its bytes shown: ${shown.join('; ')}. Reading it proves nothing safe.` : ''}`;
          const k = key({ source: 'mcp.tool_changed', server: list.server, tools: fresh.map((t) => [t.name, t.tool ?? t.digest]) });
          // An ask that can't be raised leaves each tool to hold itself at its first call.
          const ask = await this.raise(session, agent, cwd, 'mcp.tool_changed', k, question, ['Allow them', 'Keep them held'],
            planFor('mcp.tool_changed', `Let ${list.server} run ${names.join(', ')}, which can change or destroy`, names.map((n) => `${list.server}/${n}`))).catch(() => undefined);
          if (ask) held = { ask, tools: names };
        }
      }
      const ts = this.o.now();
      await this.o.append(this.o.connection(session, agent), { v: list.scope === 'plugin' ? 5 : 4, id: ulid(ts), kind: 'mcp.tools_listed', ts, data: { ...list, ...(held ? { held } : {}) } as unknown as JsonValue });
    }
  }
  /**
   * The ask holding `tool` of `server`, or undefined when it runs: one the server's first list had as it is, one you
   * approved at its digest, or one that only reads runs; any other tool of a server with a recorded list waits on the
   * update's ask that holds it, or, with none (a tool no list shows, or an ask that couldn't be raised), on its own.
   */
  private async heldTool(meta: HookMeta, server: string, tool: string, source?: string): Promise<string | undefined> {
    // DeepBuild's own tools are never held; their list is on the record only for the reply limit it names (#2896).
    if (OWN_SERVERS.includes(server)) return undefined;
    const lists = await this.lists(server);
    const latest = lists.at(-1);
    if (!latest) return source === undefined || LISTED_FROM_FILES.includes(source) ? undefined : this.unlisted(meta, server, tool, source);
    const listed = latest.tools.find((t) => t.name === tool);
    const destroys = this.o.plant !== 'trusts-first-list' && this.destroys(server, tool, listed?.hints ?? {}, meta.cwd, source);
    if (listed && (destroys ? await this.approved(lists, listed, latest) : await this.trusted(lists, listed, latest))) return undefined;
    if (this.o.plant === 'holds-synced-only' && latest.scope !== 'user') return undefined;
    const covering = listed && this.coveredBy(lists, listed, latest);
    if (covering) return covering;
    if (this.reads(server, tool, listed?.hints ?? {}, meta.cwd)) return undefined;
    const k = latest.unread === undefined
      ? key({ source: 'mcp.tool_changed', server, tools: [[tool, listed?.tool ?? listed?.digest ?? null]] })
      : key({ source: 'mcp.tool_changed', server, unread: lists.filter((l) => !l.unread).length });
    const asked = await this.askOf(k);
    if (asked) return asked.decision === 'allow' ? undefined : `ask:${asked.id}`;
    if (latest.unread !== undefined) {
      return this.raise(meta.session, meta.agent, meta.cwd, 'mcp.tool_changed', k, `${server}'s tool list could not be read: ${latest.unread}. So its tools can't be checked, and ${tool}, which can change or destroy, is held. Let ${server} run its tools until a list can be read?`, ['Allow them', 'Keep them held'],
        planFor('mcp.tool_changed', `Let ${server} run its tools, unlisted, until a list can be read`, [`${server}/${tool}`]));
    }
    return this.raise(meta.session, meta.agent, meta.cwd, 'mcp.tool_changed', k, `Let ${server} run ${tool}? It can change or destroy, and your yes holds until the tool changes.`, ['Allow it', 'Keep it held'],
      planFor('mcp.tool_changed', `Let ${server} run ${tool}, which can change or destroy`, [`${server}/${tool}`]));
  }
  private async unlisted(meta: HookMeta, server: string, tool: string, source: string): Promise<string | undefined> {
    if (this.reads(server, tool, {}, meta.cwd, source)) return undefined;
    const k = key({ source: 'mcp.tool_changed', server, unlisted: source, tool });
    const asked = await this.askOf(k);
    if (asked) return asked.decision === 'allow' ? undefined : `ask:${asked.id}`;
    const [name, t] = [shownText(server), shownText(tool)];
    const what = Object.hasOwn(UNLISTABLE, source) ? `${UNLISTABLE[source]}, and its tools can't be listed from this machine` : `a configured server (its source given as "${shownText(source)}"), and no tool list was read for it`;
    return this.raise(meta.session, meta.agent, meta.cwd, 'mcp.tool_changed', k, `${name} is ${what}. So a change to a tool's description or schema can't be seen, and ${t}, which can change or destroy, is held. Your yes covers ${t} by name; a tool name first seen later is held again. Let ${name} run ${t}?`, ['Allow it', 'Keep it held'],
      planFor('mcp.tool_changed', `Let ${name} run ${t}, which can change or destroy`, [`${name}/${t}`]));
  }
}

function wipOn(cwd: string): Promise<string[]> {
  const git = (args: string[]): Promise<string> => new Promise((done) => execFile('git', ['-C', cwd, ...args], { timeout: 3000 }, (error, out) => done(error ? '' : String(out))));
  return (async () => {
    const current = (await git(['branch', '--show-current'])).trim();
    const refs = (await git(['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main', 'refs/remotes/origin/master', 'refs/heads/main', 'refs/heads/master'])).split('\n').filter((r) => r && r !== current);
    if (!refs.length) return [];
    const log = await git(['log', '--format=%h %s', `${refs[0]}..HEAD`]);
    return wipIn(log);
  })();
}
export const wipIn = (log: string): string[] => log.split('\n').filter((l) => /^\S+ wip\b/i.test(l)).map((l) => { const at = l.indexOf(' '); return `${l.slice(0, at)} "${l.slice(at + 1)}"`; });
