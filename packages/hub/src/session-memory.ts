import type { HubEvents, HubRuntime } from './hub-capabilities.js';
import type { AnswerDeliveryPort, SessionStatePort, McpOperationsPort } from './hub-ports.js';

import { existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';

import { join } from 'node:path';

import { type Asks } from '@deepbuild/asks';

import { sha256Hex } from '@deepbuild/contracts';
import { type EvidenceStore } from '@deepbuild/evidence';

import { FOREIGN, transcriptReaders } from '@deepbuild/adapters';
import { compareReplay, openRecordReader, type Message, type RecordStore, type ReplayRun } from '@deepbuild/record';
import type { Runner } from '@deepbuild/runner';
import type { DecisionsProvider } from './decisions-port.js';

import { Confirmer } from './confirm.js';
import { RemovalApplication } from './removal-application.js';
import type { Durable } from './vfs.js';

import { addGuards, provenGuards, writeStanding } from './guards.js';
import { draftGuards, productionGuard, setupContexts } from './rule-drafts.js';
import { captureRejected, decisionKey, guardOf, keepLesson, lessonId, lessonsOf, repoFolders, syncRejected, tasteBlock, tastesFor, type Lesson } from './memory.js';

import { toolClasses } from './hookmap.js';
import { draftOf, NO_EFFECT, permissionRule, readPermissions, type PermissionDraft } from './permission-rules.js';
import { type Piece } from './context-fit.js';

import { agentOf, marksOf, pathsOf, rulesOwnedAs } from './rule-load.js';
import { cachedLost, cachedRuleFiles, diffPaths, foldersAbove, handleOf as ruleHandle, indexFiles, pageLines, reaches, reachOf as ruleReach, reachSince, readHeld, readRuleFiles, repoRoot, reviewedOf, rubricLines, ruleFilesAt, ruleId, rulesInFile, rulesOf, saveHeld, savePage, sameRule, sentBackOf, setOf, tokensOf, type FilesRead, type Held, type LostRead, type Rule, type RuleFile, type RuleFileBefore } from './rules.js';
import type { RubricRule } from './review-port.js';

import { deepHook, repoOf, type Root } from './paths.js';

import type { WikiBuild, KnowledgeProvider } from './knowledge-port.js';

import { standingRules } from './standing.js';

import { Refused, refusal, ulid, type CoreOptions, type HookMeta, type HookRef } from './wire.js';
import type { CallContext } from './session-types.js';

import { LateHooks, untell, type CarriedBy } from './rules-heard.js';
import { TYPED_RULE, RULES_HEAD, SLICE_HEAD, letters, rulePieces, type Obj, isObj } from "./hub-shared.js";

const PERMISSION_ASKS = 'permission-asks.json';

export interface SessionMemoryOptions {
  decisions: Pick<DecisionsProvider, 'evidence' | 'judge'>;
  cwdOf: KnowledgeProvider['cwdOf'];
  removal: KnowledgeProvider['removal'];
  addition: KnowledgeProvider['addition'];
  settings: CoreOptions;
  services: {
    readonly record: RecordStore;
    readonly now: () => number;
    readonly asks: Asks;
    readonly raw: RecordStore['raw'];
    readonly root: Root;
    readonly store: EvidenceStore;
    readonly wikiBuild: WikiBuild;
    readonly confirmer: Confirmer;
    readonly runner: Runner;
    readonly durable: Durable;
    readonly rulesRead: () => Promise<string>;
  };
  delivery: () => Pick<AnswerDeliveryPort, "routes">;
  mcp: () => Pick<McpOperationsPort, "proposeRuleRemoval">;
  state: () => Pick<SessionStatePort, "agentAbove">;
  events: Pick<HubEvents, "connection" | "append" | "appendReading">;
kernel: Pick<HubRuntime, "config">;

}

function bestRepeats(runs: readonly ReplayRun[]): ReplayRun[] {
  return runs.map((r) => {
    const best = Math.max(...runs.filter((o) => o.task === r.task && o.side === r.side && typeof o.metrics.grade === 'number').map((o) => o.metrics.grade as number));
    return Number.isFinite(best) ? { ...r, metrics: { ...r.metrics, grade: best } } : r;
  });
}

/** SessionMemory: owns its domain state; services are resolved only when used. */
export class SessionMemory {
  private readonly application: RemovalApplication;
  constructor(private readonly options: SessionMemoryOptions) { this.application = new RemovalApplication(() => this.options.services); }
  recoverRemovals(): Promise<void> { return this.application.recover(); }

  /** The taste calls each session was given since it started, and the sessions whose first prompt was read for its screen (#111). */
  tasted = new Map<string, Set<string>>();

  /** What each session was given of your rules (#344): the set's handles, each with the hook whose reply carried it, whether its next prompt carries every rule you typed, and a rule file's lines before an agent's edit. */
  ruleState = new Map<string, { given: CarriedBy; restored: boolean; typed: Set<string>; full: boolean; editing: Map<string, RuleFileBefore[]> }>();

  /** Each repo's rule files, read at most once a few seconds, so a call's notice reads no folder tree. */
  private ruleFiles = new Map<string, FilesRead>();
  private ruleLost = new Map<string, LostRead>();
  private raising = new Map<string, Promise<string | undefined>>();

  firstPrompted = new Set<string>();

  /** One round of judging your standing rules by what later broke, at the margin and over the window in your settings (#23). */
  async judgeRules(): Promise<void> {
    const { margin, windowMs } = this.options.kernel.config().rules;
    for (const e of await this.options.decisions.evidence({ record: this.options.services.record, now: this.options.services.now(), window: windowMs })) {
      await this.options.services.asks.judged(this.options.events.connection('core'), e.decision, { rule: e.rule, yours: e.yours, margin, judgment: this.options.decisions.judge(e.rule, e.yours, margin) });
    }
    await this.syncStanding();
    await syncRejected(this.options.services.raw, this.options.services.root.dir);
  }

  /** The past taste decisions `said` names a screen for that this session wasn't given since it started (#111). */
  async tasteAt(session: string, cwd: string, said: string, starting: boolean): Promise<string | undefined> {
    const given = starting ? new Set<string>() : this.tasted.get(session) ?? new Set<string>();
    this.tasted.set(session, given);
    const fresh = (await tastesFor(this.options.services.raw, repoOf(cwd), said)).filter((t) => !given.has(t.ask));
    for (const t of fresh) given.add(t.ask);
    return tasteBlock(fresh);
  }

  /** `deep memory`'s list (#111). */
  async lessons(): Promise<Lesson[]> {
    const lessons = [...await lessonsOf(this.options.services.raw, await repoFolders(this.options.services.record, this.options.services.store, this.options.cwdOf)), ...await this.ruleLessons()];
    return lessons.map((l, i) => ({ ...l, rank: i + 1 }));
  }

  // ---- Your rules (#344): the rules page, the start slice's rules, rules you type, scoped notices and held rule lines.
  /** The rules you typed, in force: base changes to `rule:typed<id>`. */
  private async typedRules(): Promise<{ target: string; text: string }[]> {
    const rows = (await this.options.services.record.raw(`SELECT target, diff FROM learned_layer WHERE kind IN ('learn.applied', 'learn.widened') AND state = 'applied' AND layer = 'base' AND target LIKE 'rule:typed%' ORDER BY log_pos`)) as { target: string; diff: string }[];
    return rows.map((r) => ({ target: r.target, text: r.diff.replace(/^\+ /, '') }));
  }

  /** The rule lines an agent's edit removed, still in force; each leaves once you apply the proposal it became. */
  private async heldRules(): Promise<Held[]> {
    const dir = this.options.services.root.dir;
    const applied = new Set<Held>();
    for (const h of readHeld(dir)) {
      const [answer] = (await this.options.services.record.raw(`SELECT json_extract(data, '$.answer') AS answer FROM events WHERE kind = 'ask.answered' AND subject = ? ORDER BY log_pos DESC LIMIT 1`, [h.ask])) as { answer: unknown }[];
      if (answer?.answer === 'apply') applied.add(h);
    }
    const gone = (h: Held) => [...applied].some((a) => a.id === h.id && a.repo === h.repo && a.ask === h.ask);
    const held = readHeld(dir);
    const kept = held.filter((h) => !gone(h));
    if (kept.length !== held.length) saveHeld(dir, kept);
    return kept;
  }

  /** Every rule on the page: each repo a session worked in, your user-level files and the rules you typed. */
  private async allRules(guards: readonly { name: string; rule: string }[]): Promise<{ rules: Rule[]; files: RuleFile[]; repos: string[] }> {
    // The record's sessions, and the ones whose hooks reached the hub but aren't folded into it yet.
    const worktrees = [...((await this.options.services.record.raw('SELECT DISTINCT worktree FROM sessions WHERE worktree IS NOT NULL')) as { worktree: string }[]).map((w) => w.worktree), ...[...this.options.delivery().routes.values()].map((r) => r.cwd)];
    const repos = [...new Set(worktrees.map((w) => repoRoot(w)).filter((r): r is string => r !== undefined))].sort();
    const files = [...repos.flatMap((repo) => [...readRuleFiles(repo, null), ...indexFiles(repo)]), ...readRuleFiles(undefined)];
    return { rules: rulesOf({ files, typed: await this.typedRules(), held: await this.heldRules(), guards }), files, repos };
  }

  /** What the start slice gives a session of your rules: every rule for all paths but the files its own agent reads, then the slice's entries. */
  private async startSet(session: string, cwd: string, agent: string): Promise<{ handles: string[]; lines: Map<string, string> }> {
    const repo = repoRoot(cwd);
    const own = rulesOwnedAs(agent);
    const lines = new Map<string, string>();
    const held = await this.heldRules();
    const read = repo ? cachedRuleFiles(this.ruleFiles, repo, held.flatMap((h) => (h.repo === repo ? foldersAbove(h.file) : []))) : [];
    const lost = repo ? cachedLost(this.ruleLost, repo, read, own) : [];
    const files = [...read, ...readRuleFiles(undefined)];
    const imported = new Set(files.flatMap((f) => (f.native === own && f.scope === 'all' ? f.imports ?? [] : [])));
    for (const r of rulesOf({ files, typed: [], held, guards: [], repo })) {
      if (r.scope === 'all' && !imported.has(r.path ?? '') && reaches(r, own, lost)) lines.set(ruleHandle(r), r.text);
    }
    for (const e of await this.options.services.record.startSlice(session)) lines.set(e.target, e.text);
    // A rule you typed whose save is still on its way is in every session's set already (#2539, #344).
    for (const [target, text] of this.typing) if (!lines.has(target)) lines.set(target, text);
    return { handles: [...lines.keys()], lines };
  }

  ruleStateOf(session: string) {
    let st = this.ruleState.get(session);
    if (!st) this.ruleState.set(session, (st = { given: new Map(), restored: false, typed: new Set(), full: false, editing: new Map() }));
    return st;
  }

  /**
   * The record of what a session was given, at the log position its rules and start slice were read at. Appended, not
   * waited for: it commits behind any evidence sync, and a hook's reply never waits for one (#2539).
   */
  private async delivered(session: string, via: 'start' | 'prompt' | 'notice', rules: string[]): Promise<void> {
    const [row] = (await this.options.services.record.raw('SELECT COALESCE(MAX(log_pos), 0) AS pos FROM events')) as { pos: number }[];
    const ts = this.options.services.now();
    void this.options.events.append(this.options.events.connection('core', { session }), { v: 1, id: ulid(ts), kind: 'session.rules_delivered', ts, subject: `session:${letters(session)}`, data: { via, pos: Number(row?.pos ?? 0), rules } })
      .catch((error: unknown) => process.stderr.write(`deep hub: the rules given to ${session} were not recorded: ${error instanceof Error ? error.message : String(error)}\n`));
  }
  /** The rules you typed on their way to the record, by target, and each one's save (#2539). */
  /** The core forgot the session (#1866). */
  forget(session: string): void {
    this.tasted.delete(session);
    this.ruleState.delete(session);
    this.firstPrompted.delete(session);
  }
  private readonly typing = new Map<string, string>();
  private readonly saving = new Map<string, Promise<void>>();
  private rejecting: Promise<void> = Promise.resolve();
  private readonly unsaved = new Map<string, Promise<unknown>>();
  /** Settles once every rule typed and every rejection so far is saved or failed, and each rule line not saved is said. */
  async saved(): Promise<void> { await Promise.all([this.rejecting, ...this.saving.values(), ...this.unsaved.values()]); }
  async savePrompt(meta: HookMeta, from: string): Promise<void> {
    const prompt = meta.fields?.prompt ?? '';
    this.captureRejection(meta, prompt, from);
    if (![...prompt.matchAll(TYPED_RULE)].some((m) => m[1]!.trim())) return;
    if (from === 'person') {
      for (const rule of await this.saveTyped(prompt)) this.ruleStateOf(meta.session).typed.add(rule);
      return;
    }
    const reading = `A rule line in a prompt nobody typed was not saved (origin: ${from}).`;
    const said = `${meta.session}\0${reading}`;
    const [seen] = this.unsaved.has(said) ? [true] : await this.options.services.record.raw(`SELECT 1 FROM events WHERE session_id = ? AND kind = 'session.reading' AND json_extract(data, '$.reading') = ? LIMIT 1`, [meta.session, reading]);
    if (seen) return;
    this.unsaved.set(said, this.options.events.appendReading(meta.session, meta.agent, reading)
      .catch((error: unknown) => { process.stderr.write(`deep hub: ${meta.session}'s reading was not recorded: ${error instanceof Error ? error.message : String(error)}\n`); })
      .finally(() => this.unsaved.delete(said)));
  }
  private captureRejection(meta: HookMeta, prompt: string, from: string): void {
    if (from !== 'person' || !prompt.includes('rejected:')) return;
    const message = { id: meta.id, role: 'user', text: prompt, outside: false } as Message;
    const unread = [{ session: meta.session.replace(/[^0-9A-Za-z]/g, ''), project: repoOf(meta.cwd) ?? null, messages: [message], from: 0 }];
    this.rejecting = this.rejecting.then(async () => {
      await captureRejected(this.options.services.record, this.options.events.connection('cli'), this.options.services.now, unread, true);
      await syncRejected(this.options.services.raw, this.options.services.root.dir).catch(() => undefined);
    }).catch((error: unknown) => { process.stderr.write(`deep hub: ${meta.session}'s rejection was not saved: ${error instanceof Error ? error.message : String(error)}\n`); });
  }

  readonly late = new LateHooks();
  untell(hook: HookRef): void { untell(this.ruleState.get(hook.session)?.given, hook); }
  wentLate(hook: HookRef): void { this.late.add(hook.id); this.untell(hook); }
  async told(session: string, rules: readonly string[]): Promise<void> { for (const rule of rules) await this.delivered(session, 'notice', [rule]); }

  /** At a session's start: its rules, first; after a compaction or a resume its next prompt carries every rule you typed, and a scoped rule is heard once more. */
  async startRules(meta: HookMeta): Promise<Piece[] | undefined> {
    const st = this.ruleStateOf(meta.session);
    const set = await this.startSet(meta.session, meta.cwd, meta.agent);
    st.given = new Map(set.handles.map((h) => [h, meta.id]));
    st.restored = true;
    st.typed.clear();
    await this.delivered(meta.session, 'start', set.handles);
    return set.lines.size ? [{ text: SLICE_HEAD, keep: true }, ...rulePieces(RULES_HEAD, [...set.lines])] : undefined;
  }

  /** A rule you type, `rule: <text>.`, saved at once as yours; resolves with the targets this prompt typed. */
  private async saveTyped(prompt: string): Promise<Set<string>> {
    const out = new Set<string>();
    if (prompt.includes('<task-notification>')) return out;
    // This prompt's rules, saved one after another in the order typed, and any it repeats that are still on their way.
    let mine: Promise<void> = Promise.resolve();
    const waits: Promise<void>[] = [];
    // The rules on their way, read before the record: one whose save lands meanwhile is in one or the other.
    const onTheirWay = [...this.typing.keys()];
    const have = new Set([...(await this.typedRules()).map((t) => t.target), ...onTheirWay]);
    for (const m of prompt.matchAll(TYPED_RULE)) {
      const text = m[1]!.trim();
      if (!text) continue;
      const target = `rule:typed${ruleId('you', text)}`;
      out.add(target);
      if (have.has(target)) {
        const pending = this.saving.get(target);
        if (pending) waits.push(pending);
        continue;
      }
      have.add(target);
      this.typing.set(target, text);
      // Its evidence's event and the change commit as no session's do, behind every commit before them, so behind any
      // evidence sync (#2539). The rule's own words are its evidence, never the rest of the prompt.
      const save: Promise<void> = mine.then(async () => {
        const at = await this.options.services.record.keep(this.options.events.connection('core'), { bytes: new TextEncoder().encode(`rule: ${text}.`), kind: 'user.rule', source: 'prompt' });
        const ts = this.options.services.now();
        await this.options.events.append(this.options.events.connection('cli'), { v: 1, id: ulid(ts), kind: 'learn.applied', ts, data: { layer: 'base', target, diff: `+ ${text}`, evidence: [{ at, quote: text }], scope: 'all', replay: null, applied_by: 'you', supersedes: null } });
      }).catch((error: unknown) => { process.stderr.write(`deep hub: your rule ${target} was not saved: ${error instanceof Error ? error.message : String(error)}\n`); })
        .finally(() => { this.typing.delete(target); this.saving.delete(target); });
      this.saving.set(target, save);
      mine = save;
      waits.push(save);
    }
    // The reply waits for these saves unless, or until, a sync of stored evidence runs: with none, they commit at once,
    // and a hook after the reply reads them in the record (#2066); with one, the reply goes, and they may land behind
    // it, after the reply (#2539).
    const sync = waits.length ? this.options.services.record.untilSync?.() : undefined;
    if (sync) await Promise.race([Promise.all(waits), sync]);
    return out;
  }

  /** At a prompt: a new set (a rule typed anywhere, a slice entry) is carried and recorded; after a compaction or a resume, every rule you typed. */
  async promptRules(meta: HookMeta): Promise<Piece[] | undefined> {
    const st = this.ruleStateOf(meta.session);
    const set = await this.startSet(meta.session, meta.cwd, meta.agent);
    if (!st.restored) {
      const [last] = (await this.options.services.record.raw(`SELECT json_extract(data, '$.rules') AS rules FROM events WHERE session_id = ? AND kind = 'session.rules_delivered' AND json_extract(data, '$.via') <> 'notice' ORDER BY log_pos DESC LIMIT 1`, [meta.session])) as { rules: string }[];
      for (const h of last ? JSON.parse(last.rules) as string[] : []) st.given.set(h, '');
      st.restored = true;
    }
    const fresh = set.handles.filter((h) => !st.given.has(h));
    if (!fresh.length && !st.full && set.handles.length === st.given.size) return undefined;
    const typedAll = await this.typedRules();
    for (const t of typedAll) if (!set.lines.has(t.target)) set.lines.set(t.target, t.text);
    const typed = st.full ? typedAll.map((t) => t.target) : [];
    const carried = [...new Set([...typed, ...fresh])].filter((h) => !st.typed.has(h));
    st.given = new Map(set.handles.map((h) => [h, carried.includes(h) ? meta.id : st.given.get(h) ?? '']));
    for (const h of set.handles) st.typed.delete(h);
    st.full = false;
    await this.delivered(meta.session, 'prompt', set.handles);
    return carried.length ? rulePieces(`${RULES_HEAD}${typed.length ? ', every rule you typed again after the compaction or resume' : ', new since your last prompt'}`, carried.map((h) => [h, set.lines.get(h)!])) : undefined;
  }

  /**
   * At a tool call, behind its hook (#344): an agent's edit of a rule file, read before the call by the server and after
   * it here, and each rule line it removed held.
   */
  async ruleHook(meta: HookMeta): Promise<void> {
    if (meta.event === 'SessionEnd') this.ruleState.delete(meta.session);
    if (FOREIGN.has(meta.agent) || !meta.session || (meta.event !== 'PreToolUse' && meta.event !== 'PostToolUse')) return;
    const st = this.ruleStateOf(meta.session);
    const key = meta.toolUse ?? '';
    if (meta.event === 'PreToolUse' && meta.rulesBefore && key) st.editing.set(key, meta.rulesBefore);
    const before = meta.event === 'PostToolUse' ? st.editing.get(key) : undefined;
    const repo = before ? repoRoot(meta.cwd) : undefined;
    if (before) st.editing.delete(key);
    if (before && repo) await this.holdRemoved(meta.session, meta.agent, repo, before);
  }

  /** Each rule line an agent's edit removed stays in force, held, and becomes one proposal to you, as deep_propose's are. */
  private async holdRemoved(session: string, agent: string, repo: string, before: { file: string; scope: string; rules: string[] }[]): Promise<void> {
    this.ruleFiles.delete(repo);
    const held = readHeld(this.options.services.root.dir);
    const fresh: Held[] = [];
    for (const b of before) {
      const after = new Set(rulesInFile(join(repo, b.file)).map(sameRule));
      for (const text of b.rules.filter((r) => !after.has(sameRule(r)))) {
        const id = ruleId(b.file, text);
        if (held.some((h) => h.id === id && h.repo === repo)) continue;
        const h: Held = { id, text, file: b.file, scope: b.scope, repo, proposal: null, ask: null, session };
        held.push(h);
        fresh.push(h);
      }
    }
    saveHeld(this.options.services.root.dir, held);
    for (const h of fresh) {
      const error = await this.raiseHeld(h);
      if (error !== undefined) await this.options.events.appendReading(session, agent, `The rule “${h.text.slice(0, 3000)}” in ${h.file.slice(0, 500)} stays held: an agent's edit took its line out, and its proposal to you couldn't be raised (${error.slice(0, 3000)}). It is raised again at the next rules sync.`).catch(() => undefined);
    }
  }

  private raiseHeld(h: Held): Promise<string | undefined> {
    const key = `${h.repo}\0${h.id}`;
    const running = this.raising.get(key);
    if (running) return running;
    const raised = this.raiseOnce(h).finally(() => this.raising.delete(key));
    this.raising.set(key, raised);
    return raised;
  }

  private async raiseOnce(h: Held): Promise<string | undefined> {
    if (readHeld(this.options.services.root.dir).some((x) => x.id === h.id && x.repo === h.repo && x.ask !== null)) return undefined;
    try {
      const made = await this.options.mcp().proposeRuleRemoval(h.session, h.repo, `wiki:rules#${h.id}`, `Remove the rule “${h.text}” from ${h.file}. An agent's edit took this line out; the rule stays in force on the rules page until you apply this.`);
      const held = readHeld(this.options.services.root.dir);
      const at = held.find((x) => x.id === h.id && x.repo === h.repo);
      if (at) Object.assign(at, { proposal: String(made.proposal), ask: String(made.ask) });
      saveHeld(this.options.services.root.dir, held);
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  /**
   * What a review of the diff from `since` (the base on a first round) to `head` puts in its request (#1512): every
   * text-only rule on the rules page that you wrote, the claim's repo's read at its base `base` through git (`dir`, the
   * hub's object store), never from the checkout the claim could change, with your user-level files and the rules you
   * typed; each whose scope covers a path of the diff, as a rubric line. A repo you don't trust is outside content: its
   * files' rules never join. A shared rule you kept from the keep-or-remove list joins as yours; a claim an agent
   * inferred or proposed, which you never kept, never does.
   */
  async reviewRules(dir: string, cwd: string | undefined, { base }: { base: string }, since: string | undefined, head: string, trusted: (cwd: string) => Promise<boolean>): Promise<RubricRule[]> {
    if (cwd === undefined) return [];
    if (this.options.settings.plant === 'rubric-holds-every-rule') return this.everyRule();
    const guards = await this.ruleGuards();
    const files = [...(await trusted(cwd) ? ruleFilesAt(dir, base, repoRoot(cwd) ?? cwd) : []), ...readRuleFiles(undefined)];
    return rubricLines([...rulesOf({ files, typed: await this.typedRules(), held: [], guards }), ...await this.keptRules(guards)], diffPaths(dir, since ?? base, head));
  }

  /** #1512's planted rubric: every rule the hub knows (the page's, whatever enforces it, and each one an agent proposed), at no size. */
  private async everyRule(): Promise<RubricRule[]> {
    const proposed = (await this.options.services.record.raw("SELECT id, json_extract(data, '$.diff') AS diff FROM events WHERE kind = 'learn.proposed' AND json_extract(data, '$.target') LIKE 'wiki:rules%'")) as { id: string; diff: string }[];
    return [...(await this.allRules([])).rules.map((r) => ({ id: r.id, text: r.text, tokens: 0 })), ...proposed.map((p) => ({ id: p.id, text: p.diff.replace(/^\+ /, ''), tokens: 0 }))];
  }

  /** The shared rules you kept from the keep-or-remove list (#111): the wiki's claims on the rules page, yours by your decision, for every path. */
  private async keptRules(guards: readonly { name: string; rule: string }[]): Promise<Rule[]> {
    const decided = new Set(((await this.options.services.record.raw("SELECT key FROM decisions WHERE state = 'active'")) as { key: string }[]).map((d) => d.key));
    const claims = (await this.options.services.record.raw("SELECT handle, text FROM wiki_claims WHERE state = 'in force' AND page = 'rules'")) as { handle: string; text: string }[];
    return claims.filter((c) => decided.has(decisionKey(lessonId('shared-rule', c.handle)))).map((c) => {
      const guard = guards.find((g) => sameRule(g.rule) === sameRule(c.text));
      return { id: c.handle.slice('wiki:rules#'.length), text: c.text, file: 'kept by you', scope: 'all', known: 'you', tokens: tokensOf(c.text), enforcer: guard ? { kind: 'guard', name: guard.name } : { kind: 'text' } };
    });
  }

  async draftRules(): Promise<Obj> {
    const { rules } = await this.allRules([]);
    return draftGuards(rules, this.options.settings.plant, undefined, setupContexts(this.options.services.root.wiki)) as unknown as Obj;
  }

  async rulesAt(cwd: string): Promise<Rule[]> {
    const repo = repoRoot(cwd);
    return rulesOf({ files: [...(repo ? cachedRuleFiles(this.ruleFiles, repo) : []), ...readRuleFiles(undefined)], typed: await this.typedRules(), held: [], guards: [] });
  }

  /** `deep rules sync`: the rules page, each rule with its file, scope, size and what enforces it, written through the wiki. */
  async syncRules(): Promise<Obj> {
    for (const h of readHeld(this.options.services.root.dir)) if (h.ask === null) await this.raiseHeld(h);
    this.ruleFiles.clear();
    this.ruleLost.clear();
    const { production } = setupContexts(this.options.services.root.wiki);
    if (production) await addGuards(this.options.services.root.dir, productionGuard(production, this.options.settings.plant), { deepHook: deepHook(), classes: toolClasses(), plant: this.options.settings.plant });
    const guards = await this.ruleGuards();
    const { rules: written, files, repos } = await this.allRules(guards);
    const permitted = await this.permissionRules(repos, guards);
    const rules = [...written, ...permitted];
    const lost = repos.flatMap((repo) => cachedLost(this.ruleLost, repo, files));
    const recorded = await this.recordedLoads();
    const since = reachSince(this.options.services.now(), 30);
    savePage(this.options.services.root.dir, pageLines(rules, files, (r) => marksOf(r.path ?? '', r.line ?? 0, lost, recorded), { read: await reviewedOf(this.options.services.raw, since, await this.options.services.rulesRead()), sent: await sentBackOf(this.options.services.raw, since) }));
    await this.options.services.wikiBuild.writeRules();
    return { rules: rules.length, files: new Set(rules.map((r) => `${r.repo ?? ''} ${r.file}`)).size };
  }

  private async permissionRules(repos: readonly string[], guards: readonly { name: string; rule: string }[]): Promise<Rule[]> {
    const plant = this.options.settings.plant;
    if (plant === 'permissions-instruction-files-only') return [];
    let installed: Record<string, unknown> = {};
    try { installed = (JSON.parse(readFileSync(join(this.options.services.root.dir, 'rules.json'), 'utf8')) as { entries?: Record<string, unknown> }).entries ?? {}; } catch { installed = {}; }
    const drafts: PermissionDraft[] = [];
    const out: Rule[] = [];
    for (const p of readPermissions(repos)) {
      const draft = draftOf(p);
      if (!draft && plant === 'permissions-drop-unmapped') continue;
      if (draft && plant === 'env-redact-only' && String(draft.entry.match).startsWith('read:')) Object.assign(draft.entry, { mode: 'warn', fail_closed: false });
      const guard = draft && (draft.name in installed || guards.some((g) => g.name === draft.name));
      if (draft && !guard) drafts.push(draft);
      out.push(permissionRule(p, guard ? `guard ${draft.name}` : draft ? `drafted as ${draft.name}, waiting for your approval` : NO_EFFECT));
    }
    await this.askPermissions(drafts);
    return out;
  }

  private permissionAsks(): Record<string, { drafts: string[]; entries: Record<string, unknown>; proofs: Record<string, unknown>; answered?: string }> {
    try { return JSON.parse(readFileSync(join(this.options.services.root.dir, PERMISSION_ASKS), 'utf8')) as ReturnType<SessionMemory['permissionAsks']>; } catch { return {}; }
  }

  private async askPermissions(drafts: readonly PermissionDraft[]): Promise<void> {
    if (!drafts.length) return;
    const asked = this.permissionAsks();
    const names = drafts.map((d) => d.name).sort();
    if (Object.values(asked).some((a) => JSON.stringify(a.drafts) === JSON.stringify(names))) return;
    const ref = sha256Hex(Buffer.from(names.join('\n')));
    const listed = drafts.map((d) => `${d.rule} (${d.file}) as ${String(d.entry.match)}`);
    const question = `Make your Claude Code permission rules hold for every agent? ${drafts.length} guard entr${drafts.length === 1 ? 'y' : 'ies'}, each with a planted call it denies and a twin it allows: ${listed.join('; ')}.`;
    const ask = await this.options.services.asks.raise(this.options.events.connection('core'), 'rules.permissions', {
      kind: 'authority', may_answer: 'trusted_path', question: question.slice(0, 8192), options: [{ id: 'approve', label: 'Install them', decision: 'allow' }, { id: 'decline', label: "Don't install them", decision: 'deny' }],
      recommended: null, deadline: this.options.services.now() + 7 * 86_400_000, fallback: 'you', default: 'decline', provisional: false, owner: 'you', key: ref, pinned_to: { kind: 'evidence', ref },
    }, { steps: drafts.map((d) => ({ does: `Install the guard entry ${d.name} for ${d.rule}: ${String(d.entry.match)}, ${String(d.entry.mode)}`.slice(0, 8192), changes: ['~/.deepbuild/rules.json', '~/.deepbuild/proofs.json'], undo: `Remove ${d.name} from ~/.deepbuild/rules.json`, public: false, cost: 0 })), diff: ref });
    asked[ask] = { drafts: names, entries: Object.fromEntries(drafts.map((d) => [d.name, d.entry])), proofs: Object.fromEntries(drafts.map((d) => [d.name, d.proofs])) };
    writeFileSync(join(this.options.services.root.dir, PERMISSION_ASKS), `${JSON.stringify(asked, null, 2)}\n`);
  }

  permissionsAnswered(ask: string, decision: string): boolean {
    const asked = this.permissionAsks();
    const batch = asked[ask];
    if (!batch) return false;
    if (batch.answered === 'allow') return true;
    batch.answered = decision;
    writeFileSync(join(this.options.services.root.dir, PERMISSION_ASKS), `${JSON.stringify(asked, null, 2)}\n`);
    if (decision !== 'allow') return true;
    void addGuards(this.options.services.root.dir, { v: 1, entries: batch.entries, proofs: batch.proofs }, { deepHook: deepHook(), classes: toolClasses(), plant: this.options.settings.plant })
      .then((added) => (added.status === 'installed' ? this.syncRules() : undefined)).catch(() => undefined);
    return true;
  }

  /** What sessions' agents reported they loaded (session.loaded), newest first: each agent and file, by the session that holds it. */
  private async recordedLoads(): Promise<Map<string, string>> {
    const rows = (await this.options.services.record.raw("SELECT e.session_id AS session, COALESCE(e.agent, s.agent) AS agent, e.data AS data FROM events e LEFT JOIN sessions s ON s.id = e.session_id WHERE e.kind = 'session.loaded' ORDER BY e.log_pos DESC")) as { session: string | null; agent: string | null; data: string }[];
    const out = new Map<string, string>();
    for (const row of rows) {
      let data: unknown;
      try { data = JSON.parse(row.data); } catch { continue; }
      for (const path of pathsOf(data)) {
        const key = `${agentOf(row.agent)}\u0000${path}`;
        if (!out.has(key)) out.set(key, `session:${String(row.session)}`);
      }
    }
    return out;
  }

  /** The guard entries that enforce a rule: only those whose planted call deep-hook denies and whose twin it allows now. */
  private ruleGuards(): Promise<{ name: string; rule: string }[]> {
    return provenGuards(this.options.services.root.dir, process.env.DEEP_HUB_TEST_DEEP_HOOK || deepHook());
  }

  /**
   * The rules offered for removal on the keep-or-remove list (#111): a rule a guard enforces, naming it, and a rule whose
   * path scope matched no session's tool calls in the last 60 days, naming the count. Never one you typed; once each,
   * until its text changes.
   */
  private async ruleLessons(): Promise<Lesson[]> {
    const { rules } = await this.allRules(await this.ruleGuards());
    const decided = new Set(((await this.options.services.record.raw("SELECT key FROM decisions WHERE state = 'active'")) as { key: string }[]).map((d) => d.key));
    const out: Lesson[] = [];
    for (const r of rules) {
      if (r.known !== 'repo' || r.held) continue;
      let why: string | undefined;
      if (r.enforcer.kind === 'guard') why = `The guard ${r.enforcer.name} enforces it: its planted call is denied and its twin allowed, so the line in ${r.file} only repeats it.`;
      else if (r.scope !== 'all' && r.repo) {
        const reach = await ruleReach(this.options.services.raw, r.repo, r.scope, reachSince(this.options.services.now(), 60));
        if (!reach.sessions.length) why = `Its scope ${r.scope} matched ${reach.sessions.length} sessions' tool calls in the last 60 days.`;
      }
      if (!why) continue;
      const id = this.removalId(r);
      if (!decided.has(decisionKey(id))) out.push({ id, kind: 'removal', text: r.text, rank: 0, claim: ruleHandle(r), scope: 'all', sources: [{ at: null, path: r.file, quote: r.text }], why });
    }
    return out;
  }

  private removalId(rule: Rule): string {
    return `lesson-${sha256Hex(new TextEncoder().encode(`removal ${ruleHandle(rule)} ${rule.repo ?? ''}`)).slice(0, 12)}`;
  }

  /** Repeated takes of a still-listed lesson join its eval, including while its plan is being frozen. */
  private removals = new Map<string, Promise<Obj>>();
  private confirmingRemovals = new Map<string, Promise<Obj>>();

  /** Taking a removal starts one eval; only a recorded adopt may change the file. */
  removeRule(lesson: Lesson): Promise<Obj> {
    const pending = this.removals.get(lesson.id);
    if (pending) return pending;
    const started = this.startRemoval(lesson);
    this.removals.set(lesson.id, started);
    void started.then((reply) => {
      if (reply.status === 'pending') return this.options.services.runner.wait(String(reply.job));
      return undefined;
    }).finally(() => this.removals.delete(lesson.id)).catch(() => undefined);
    return started;
  }

  /** The box's approved removal waits for its eval, rather than reporting a queued change as applied. */
  async removeRuleAndWait(lesson: Lesson): Promise<string | undefined> {
    const reply = await this.removeRule(lesson);
    if (reply.status === 'refused') return String(reply.reason);
    if (reply.status !== 'pending') return;
    const ended = await this.options.services.runner.wait(String(reply.job));
    return (await this.lessons()).some((l) => l.id === lesson.id) ? ended.result ?? ended.refused ?? `INCONCLUSIVE: ${ended.job}` : undefined;
  }

  private async startRemoval(lesson: Lesson): Promise<Obj> {
    const { rules } = await this.allRules([]);
    const rule = rules.find((r) => ruleHandle(r) === lesson.claim && r.repo && lesson.id === this.removalId(r));
    if (!rule?.repo) return { status: 'refused', reason: `${lesson.claim} is no rule in a repo file now; nothing changed.` };
    const path = join(rule.repo, rule.file);
    const original = lstatSync(path);
    if (!original.isFile() || realpathSync(path) !== join(realpathSync(rule.repo), rule.file)) return { status: 'refused', reason: `${rule.file} is not a regular rule file in its repo; nothing changed.` };
    const before = readFileSync(path, 'utf8');
    const unchanged = (): boolean => {
      try { const current = lstatSync(path); return current.isFile() && current.dev === original.dev && current.ino === original.ino && realpathSync(path) === join(realpathSync(rule.repo!), rule.file) && readFileSync(path, 'utf8') === before; }
      catch { return false; }
    };
    const lines = before.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    const front = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(before)?.[0].length ?? 0;
    let offset = 0, fenced = false;
    const at = lines.findIndex((line) => {
      const inFront = offset < front; offset += line.length;
      if (inFront) return false;
      if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; return false; }
      const m = fenced ? null : /^\s*[-*+]\s+(.+?)\s*$/.exec(line);
      return m !== null && sameRule(m[1]!) === sameRule(rule.text);
    });
    if (at < 0) return { status: 'refused', reason: `${rule.file} no longer holds “${rule.text}”; nothing changed.` };
    lines.splice(at, 1);
    const after = lines.join('');
    const given = process.env.DEEP_HUB_TEST_EVAL;
    if (!given) {
      const { root, store, runner } = this.options.services;
      const job = await runner.submit({ kind: 'eval', agent: 'claude-code', prompt: `Remove ${lesson.id}: ${rule.text}`, deadline_ms: 110 * 60_000 }, async (context) => {
        const reader = openRecordReader({ path: root.ledger, evidence: store, readers: transcriptReaders });
        let input: Awaited<ReturnType<KnowledgeProvider['removal']>>;
        try { input = await this.options.removal(reader, (sha) => store.read(sha), { id: context.job, repo: rule.repo!, file: rule.file, before, after }); }
        finally { reader.close(); }
        // Prove inactivity from the 60 days BEFORE the frozen score cohort, never from its held-out tasks.
        // A guard-backed lesson is selected by its planted check, not by the replay history.
        if (!lesson.why?.startsWith('The guard ')) {
          const cutoff = input.plan.cutoff;
          const earlier: RecordStore['raw'] = (sql, params = []) => this.options.services.record.raw(sql.replace("WHERE e.kind = 'tool.before'", "WHERE e.ts <= ? AND e.kind = 'tool.before'"), [cutoff, ...params]);
          const learned = await ruleReach(earlier, rule.repo!, rule.scope, reachSince(cutoff, 60));
          if (learned.sessions.length) throw Error(`${rule.file}'s removal was not justified before the replay cutoff; collect a later held-out cohort, nothing removed`);
        }
        await this.application.keep(context.job, input.plan, 'configuration-plan');
        const result = await input.evaluate(context);
        const evidence = await this.application.keep(context.job, result, 'configuration-result');
        context.signal.throwIfAborted();
        const answer = `${context.job}: ${result.after.outcome}: ${result.after.reason}`;
        if (result.after.outcome !== 'adopt') return `${answer}; ${rule.file} is unchanged.`;
        if (!unchanged()) return `${answer}; BLOCKED: ${rule.file} changed during the eval; nothing removed.`;
        const applied = await this.application.apply({ job: context.job, lesson, repo: rule.repo!, file: rule.file, before, after, original: { dev: original.dev, ino: original.ino }, report: evidence }, context.signal);
        this.ruleFiles.delete(rule.repo!);
        return `${answer}; ${applied}`;
      });
      return { status: 'pending', job: job.job, state: job.state };
    }
    const evaluated = JSON.parse(readFileSync(given, 'utf8')) as { outcome?: string; broke?: string[] };
    if (evaluated.outcome !== 'adopt') {
      return { status: 'refused', reason: `the configuration eval reads removing “${rule.text}” as a regression (${evaluated.outcome ?? 'no outcome'}) on ${(evaluated.broke ?? []).join(', ') || 'no named task'}; ${rule.file} is unchanged.` };
    }
    writeFileSync(path, after);
    this.ruleFiles.delete(rule.repo);
    return { decision: `removed “${rule.text}” from ${rule.file}` };
  }

  async replayAddition(proposal: string, cwd: string, file: string, line: string, until: number): Promise<string> {
    const repo = repoRoot(cwd);
    if (!repo) throw Error(`${cwd} is in no git repo, so ${file} has no past tasks to replay`);
    const path = join(repo, file);
    const before = existsSync(path) ? readFileSync(path, 'utf8') : '';
    const after = `${before}${before && !before.endsWith('\n') ? '\n' : ''}- ${line}\n`;
    const { root, store, runner } = this.options.services;
    const job = await runner.submit({ kind: 'eval', agent: 'claude-code', prompt: `Replay ${proposal}: ${line}`, deadline_ms: 110 * 60_000 }, async (context) => {
      const reader = openRecordReader({ path: root.ledger, evidence: store, readers: transcriptReaders });
      let input: Awaited<ReturnType<KnowledgeProvider['addition']>>;
      try { input = await this.options.addition(reader, (sha) => store.read(sha), { id: context.job, repo, file, before, after, until }); }
      finally { reader.close(); }
      await this.application.keep(context.job, input.plan, 'configuration-plan');
      const evaluated = await input.evaluate(context);
      const result = this.options.settings.plant === 'replay-keeps-best-repeat' ? { ...evaluated, after: compareReplay({ plan: input.plan, runs: bestRepeats(evaluated.runs) }) } : evaluated;
      await this.application.keep(context.job, result, 'configuration-result');
      return `${context.job}: ${result.after.outcome}: ${result.after.reason}; ${file} is unchanged until you apply ${proposal}.`;
    });
    return job.job;
  }

  /** `deep rules session <id>`: the set a session was given, whether a newer one is in force since, and the set a regression in it is credited to. */
  async sessionRules(params: Obj): Promise<Obj> {
    const session = String(params.session ?? '');
    const set = await setOf(this.options.services.raw, session);
    if (!set) throw new Refused(refusal('not_found', '/params/session', `No rules were recorded as given to session ${session}.`, session));
    const [row] = (await this.options.services.record.raw('SELECT worktree, agent FROM sessions WHERE id = ?', [session])) as { worktree: string | null; agent: string | null }[];
    const now = await this.startSet(session, row?.worktree ?? '', row?.agent ?? 'claude-code');
    const current = [...now.handles].sort().join('\n') === [...set.rules].sort().join('\n');
    return { session: `session:${session}`, runs: current ? 'current' : 'earlier', set: set.pos, credited_to: set.pos, loads: await this.sessionLoads(session) };
  }

  /** The instruction files a session loaded (#1514): what its agent reported, else the prediction its start recorded, saying which. */
  private async sessionLoads(session: string): Promise<Obj> {
    const reported = (await this.options.services.record.raw("SELECT data FROM events WHERE kind = 'session.loaded' AND session_id = ? ORDER BY log_pos", [session])) as { data: string }[];
    const files = reported.flatMap((r) => { try { return pathsOf(JSON.parse(r.data) as unknown); } catch { return []; } });
    if (files.length) return { from: 'agent', files: [...new Set(files)] };
    const [start] = (await this.options.services.record.raw("SELECT json_extract(data, '$.loads') AS loads FROM events WHERE kind = 'session.start' AND session_id = ? ORDER BY log_pos DESC LIMIT 1", [session])) as { loads: string | null }[];
    let loads: unknown;
    try { loads = JSON.parse(start?.loads ?? '[]'); } catch { loads = []; }
    const predicted = Array.isArray(loads) ? loads.flatMap((l) => (isObj(l) && l.kind === 'instructions' && typeof l.source === 'string' ? [l.source] : [])) : [];
    return { from: 'prediction', files: predicted };
  }

  /**
   * `deep memory keep` and `remove` (#111): yours alone, from your own terminal, once the OS confirms you. Keeping a
   * proposed guard installs it through the guard engine, checked on its planted call and twin, before the decision is saved.
   */
  async memoryAct(params: Obj, context: CallContext): Promise<Obj> {
    const verb = params.verb;
    if (context.role !== 'cli') throw new Refused(refusal('role', '/method', 'A lesson is kept or removed from the CLI, once the OS confirms you.', 'memory.act'));
    const lesson = (await this.lessons()).find((l) => l.id === params.lesson);
    if (!lesson) throw new Refused(refusal('not_found', '/params/lesson', `No lesson ${String(params.lesson)}; deep memory lists the lessons left.`, params.lesson));
    if (verb === 'remove' && lesson.claim.startsWith('wiki:rules#') && lesson.why) {
      const pending = this.confirmingRemovals.get(lesson.id) ?? this.removals.get(lesson.id);
      if (pending) return pending;
      const taking = this.confirmLesson(lesson, verb, context).then(() => this.removeRule(lesson));
      this.confirmingRemovals.set(lesson.id, taking);
      void taking.finally(() => this.confirmingRemovals.delete(lesson.id)).catch(() => undefined);
      return taking;
    }
    await this.confirmLesson(lesson, verb, context);
    if (verb === 'remove') return { decision: await this.options.services.wikiBuild.forget(lesson.claim) };
    const guard = guardOf(lesson);
    if (guard) {
      const added = await addGuards(this.options.services.root.dir, guard, { deepHook: deepHook(), classes: toolClasses(), plant: this.options.settings.plant });
      if (added.status === 'refused') return added;
    }
    return { decision: await keepLesson(this.options.services.record, this.options.events.connection('cli'), this.options.services.now, lesson) };
  }

  private async confirmLesson(lesson: Lesson, verb: unknown, context: CallContext): Promise<void> {
    // An agent may start this; the OS prompt is yours to refuse, so it says so, and shows the whole rule a guard would install.
    const agent = await this.options.state().agentAbove(context.peer);
    const why = await this.options.services.confirmer.you(`${verb === 'keep' ? 'keep' : 'remove'} the lesson “${lesson.text}”${agent ? `, asked from inside agent session ${agent}` : ''}`, { handle: lesson.id, revision: lesson.claim, process: context.peer });
    if (why) throw new Refused(refusal('unconfirmed', '', `Nothing changed: the OS didn't confirm you (${why}).`, lesson.id, true));
  }

  /** Copies your standing rules for cloud resources into rules.json, so deep-hook honours them with the hub down (#23). */
  async syncStanding(): Promise<void> {
    if (this.options.settings.plant === 'copies-no-standing-rules') return;
    const rows = (await this.options.services.record.raw(`SELECT d.id AS id, d.answer AS answer, d.state AS state, e.data AS data FROM decisions d JOIN events e ON e.id = d.ask_id AND e.kind = 'ask.created'`)) as { id: string; answer: string; state: string; data: string }[];
    const decided = rows.map((r) => {
      const data = JSON.parse(r.data) as Obj;
      return { id: r.id, answer: (JSON.parse(r.answer) as unknown) as string, state: r.state, subject: isObj(data.subject) ? data.subject : null };
    });
    writeStanding(this.options.services.root.dir, standingRules(decided));
  }
}
