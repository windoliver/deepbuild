// The fixture corpus (#47): recorded hook payloads and transcripts per agent version, under
// adapters/corpus/<agent>/<version>/<session>/. `replay` maps every payload through its adapter as a
// live event of its set's version and compares the events with the ones stored beside it; `check` is
// the preflight's lane; `record` records a fresh set from real sessions, on your own sign-in, into a
// folder of its own, so a new set joins the corpus only through a diff you approve.
import { execFile, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { redactor } from './corpus-redact.mjs';
import { delimiter, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';

const root = realpathSync(new URL('../', import.meta.url).pathname);
const LIMIT = 200_000_000; // "the corpus stays under 200 MB"
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const quote = (arg) => `'${String(arg).replaceAll("'", `'\\''`)}'`;
const parse = (text) => text.split('\n').flatMap((line) => { try { const value = JSON.parse(line); return value && typeof value === 'object' ? [value] : []; } catch { return []; } });
const lines = (path) => (existsSync(path) ? parse(readFileSync(path, 'utf8')) : []);
const folders = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort() : []);
const say = (value) => console.log(JSON.stringify(value));

// ---- Reading the corpus --------------------------------------------------------------------------

function readFacts(dir) {
  return Object.fromEntries(readdirSync(dir).filter((name) => name.endsWith('.facts.json')).map((name) => [name.slice(0, -'.facts.json'.length), { path: join(dir, name), facts: JSON.parse(readFileSync(join(dir, name), 'utf8')) }]));
}

function readSet(corpus, agent, version) {
  return folders(join(corpus, agent, version)).map((name) => {
    const dir = join(corpus, agent, version, name);
    const cases = readFileSync(join(dir, 'events.jsonl'), 'utf8').split('\n').map((text, index) => ({ text, line: index + 1 })).filter(({ text }) => text.trim())
      .map(({ text, line }) => ({ ...JSON.parse(text), line }));
    return { name, dir, ref: `${agent}/${version}/${name}`, meta: JSON.parse(readFileSync(join(dir, 'session.json'), 'utf8')), cases, transcript: lines(join(dir, 'transcript.jsonl')) };
  });
}

// Field by field, both ways: every path either side holds, with the value each side has there.
function diff(expected, actual, path = '') {
  if (Object.is(expected, actual)) return [];
  const object = (value) => value && typeof value === 'object';
  if (!object(expected) || !object(actual) || Array.isArray(expected) !== Array.isArray(actual)) return [{ path: path || '/', expected, actual }];
  const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])];
  return keys.flatMap((key) => (!(key in expected) || !(key in actual) ? [{ path: `${path}/${key}`, expected: expected[key], actual: actual[key] }] : diff(expected[key], actual[key], `${path}/${key}`)));
}

/** Replays every set; returns the printed lines and whether each set replayed clean. */
async function replayAll(corpus, factsDir, print) {
  const { replaySession } = await import('../adapters/index.mjs');
  const facts = readFacts(factsDir);
  const clean = new Map();
  for (const agent of folders(corpus)) {
    for (const version of folders(join(corpus, agent))) {
      let ok = true;
      for (const session of readSet(corpus, agent, version)) {
        const mapped = replaySession({ facts: facts[agent]?.facts, version, payloads: session.cases.map(({ payload }) => payload), transcript: session.transcript });
        session.cases.forEach((recorded, index) => {
          const got = mapped.payloads[index];
          const events = got.events.map(({ kind, data }) => ({ kind, data }));
          const diffs = Array.isArray(recorded.expect) ? diff(recorded.expect, events) : [];
          const result = !Array.isArray(recorded.expect) ? 'no-expected' : !got.verified ? 'unverified' : diffs.length ? 'mismatch' : 'match';
          if (result !== 'match') ok = false;
          print({ type: 'payload', case: `${session.ref}/events.jsonl:${recorded.line}`, agent, version, session: session.ref, hook: recorded.payload?.hook_event_name, verified: got.verified, result, diffs });
        });
        if (!mapped.verified) ok = false;
        print({ type: 'session', session: session.ref, agent, version, verified: mapped.verified, holds: mapped.verified ? 'active' : 'watch-only', readings: mapped.readings });
      }
      clean.set(`${agent}/${version}`, ok);
    }
  }
  return { clean, facts };
}

function size(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => total + (entry.isDirectory() ? size(join(dir, entry.name)) : statSync(join(dir, entry.name)).size), 0);
}

const strings = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []);
/**
 * The loop-facts conformance case (#997): a Claude Code call a recorded set shows starting work whose events wake the
 * session, one whose response names a task a later `<task-notification>` prompt names, has its entry in the loop facts.
 */
function loopFactsCase(loops, corpus) {
  // A facts folder with no loop facts (an agent's own, planted alone) has none to judge.
  if (!loops) return [];
  const named = new Set(Object.values(loops?.agents?.claude ?? {}).flatMap((section) => (section && typeof section === 'object' && !Array.isArray(section) ? Object.keys(section) : [])));
  const missing = new Map();
  for (const version of folders(join(corpus, 'claude-code'))) {
    for (const session of readSet(corpus, 'claude-code', version)) {
      const payloads = session.cases.map(({ payload }) => payload ?? {});
      const woken = new Set(payloads.flatMap((p) => (p.hook_event_name === 'UserPromptSubmit' ? [...String(p.prompt ?? '').matchAll(/<task-id>([^<]+)<\/task-id>/g)].map((m) => m[1]) : [])));
      for (const p of payloads) if (p.hook_event_name === 'PostToolUse' && !named.has(p.tool_name) && !missing.has(p.tool_name) && strings(p.tool_response).some((v) => woken.has(v))) missing.set(p.tool_name, session.ref);
    }
  }
  return [...missing].map(([tool, ref]) => [`the loop facts (loops.facts.json) name no entry for Claude Code's ${tool}, whose call in ${ref} started work whose events wake the session`, `Name ${tool} under agents.claude in adapters/loops.facts.json, with how its work is found and how it ends.`]);
}

/**
 * The mods case (#1033): Claude Code from 2.1.287 loads mods, whose tool.check can approve a call past a PreToolUse
 * deny, so its facts name them: the first versions, the event, how a mod is read without loading it, and the cases
 * where the deny holds. A facts folder without Claude Code's facts has none to judge.
 */
function modsFactsCase(claude) {
  if (!claude) return [];
  const mods = claude.mods;
  const fix = 'Give adapters/claude-code.facts.json its mods entry: since (terminal and desktop), validate, overrides, promptCalls and holdsWhen, as the permissions reference names them.';
  if (!mods || typeof mods !== 'object') return [['the Claude Code facts (claude-code.facts.json) have no mods entry, so no core rule knows a mod can approve a call past a PreToolUse deny', fix]];
  const missing = ['since', 'validate', 'overrides', 'promptCalls', 'holdsWhen'].filter((field) => mods[field] === undefined);
  if (typeof mods.since?.terminal !== 'string' || typeof mods.since?.desktop !== 'string') missing.push('since.terminal and since.desktop');
  const cases = new Set((Array.isArray(mods.holdsWhen) ? mods.holdsWhen : []).map((c) => c?.case));
  for (const c of ['managed', 'login', 'plan', 'interactive']) if (!cases.has(c)) missing.push(`holdsWhen ${c}`);
  return missing.length ? [[`the Claude Code facts' mods entry (claude-code.facts.json) lacks ${missing.join(', ')}`, fix]] : [];
}

/**
 * The adapter-facts case for Claude Code's context-output entry (#1296): the cap on a hook's injected text, the preview
 * past it, the versions they hold for and their source, and per hook event where each output goes. The hub reads the
 * cap to keep what it injects inside it, and the kit reads the channels; a file without them fails, naming the field.
 */
function contextOutputFactsCase(claude) {
  if (!claude) return [];
  const entry = claude.contextOutput;
  const fix = "Give adapters/claude-code.facts.json its contextOutput entry: capChars, previewChars, versions, source, and per hook event where additionalContext, systemMessage, stdout, stderr and stderrOnBlock go, as Claude Code's hooks reference states them.";
  if (!entry || typeof entry !== 'object') return [["the Claude Code facts (claude-code.facts.json) have no contextOutput entry, the context-output entry, so no core rule knows the cap on a hook's injected output or which outputs reach the model", fix]];
  const missing = ['capChars', 'previewChars', 'versions', 'source', 'events'].filter((field) => entry[field] === undefined).map((field) => `contextOutput.${field}`);
  const outputs = ['additionalContext', 'systemMessage', 'stdout', 'stderr', 'stderrOnBlock'];
  for (const [event, reach] of Object.entries(entry.events ?? {})) for (const output of outputs) if (reach?.[output] === undefined) missing.push(`contextOutput.events.${event}.${output}`);
  return missing.length ? [[`the Claude Code facts' context-output entry (claude-code.facts.json) lacks ${missing.join(', ')}`, fix]] : [];
}

/**
 * The adapter-facts case for Claude Code's retry records (#2019): the entry that marks a model call the agent retries,
 * its attempt, its most, its time, its identity, the causes its error names and the reply that ends them. A row reads
 * retrying from these alone; a file without them fails, naming the field.
 */
function retriesFactsCase(claude) {
  if (!claude) return [];
  const entry = claude.retries;
  const fix = "Give adapters/claude-code.facts.json its retries entry: match, attempt, max, at, id, cause and reply, as its transcripts record a model call it retries.";
  if (!entry || typeof entry !== 'object') return [["the Claude Code facts (claude-code.facts.json) have no retries entry, so no core rule reads a model call it retries", fix]];
  const missing = ['match', 'attempt', 'max', 'at', 'id', 'cause', 'reply'].filter((field) => entry[field] === undefined).map((field) => `retries.${field}`);
  return missing.length ? [[`the Claude Code facts' retries entry (claude-code.facts.json) lacks ${missing.join(', ')}`, fix]] : [];
}

function spentWindowFactsCase(claude) {
  if (!claude) return [];
  const entry = claude.stop?.cause?.spentWindow;
  const fix = "Give adapters/claude-code.facts.json's stop cause its spentWindow entry: readBy, conformance, the errors at which the hub reads the account's windows, each one the payload maps to rate_limited, and the share, a whole percent from 1 to 100.";
  if (!entry || typeof entry !== 'object') return [["the Claude Code facts (claude-code.facts.json) have no stop.cause.spentWindow, so no rate_limit stop reads as a spent plan window", fix]];
  const missing = ['readBy', 'conformance', 'errors', 'share'].filter((field) => entry[field] === undefined).map((field) => `stop.cause.spentWindow.${field}`);
  if (missing.length) return [[`the Claude Code facts' spentWindow entry (claude-code.facts.json) lacks ${missing.join(', ')}`, fix]];
  const failures = [];
  if (!Array.isArray(entry.errors) || !entry.errors.length) failures.push(["the Claude Code facts' spentWindow entry (claude-code.facts.json) names no error that reads the account's windows", fix]);
  for (const error of Array.isArray(entry.errors) ? entry.errors : []) {
    const cause = claude.stop.cause.payload?.values?.[error];
    if (cause !== 'rate_limited') failures.push([`the Claude Code facts' spentWindow entry (claude-code.facts.json) reads the windows at ${error}, which the stop's payload maps to ${cause ?? 'nothing'}, not rate_limited`, fix]);
  }
  if (!Number.isInteger(entry.share) || entry.share < 1 || entry.share > 100) failures.push([`the Claude Code facts' spentWindow share (claude-code.facts.json) is ${JSON.stringify(entry.share)}, not a whole percent from 1 to 100`, fix]);
  return failures;
}

/**
 * The adapter-facts case for an agent's rule-load entry (#1514): per version, the files it reads, which wins when two sit
 * together, its caps and how they are spent, its memory index's limits (lines and bytes), what stops a load and the
 * setting that changes it, each read from that version. The rules page, the doctor and the session facts read it; a file
 * without it fails, naming the field.
 */
const RULE_LOAD = ['versions', 'source', 'home', 'walk', 'sets', 'user', 'setting', 'modes', 'cap', 'memoryIndex', 'stops', 'loadEvent'];
function ruleLoadFactsCase(file, name, facts) {
  if (!facts) return [];
  const fix = `Give adapters/${file} its ruleLoad entry: per version, the files ${name} reads, which wins when two sit together, its caps and how they are spent, its memory index's limits, what stops a load and the setting that changes it, each with the version it was read from.`;
  const entry = facts.ruleLoad;
  if (!entry || typeof entry !== 'object') return [[`the ${name} facts (${file}) have no ruleLoad entry, the rule-load entry, so no core rule knows which rule lines reach ${name}`, fix]];
  const entries = Array.isArray(entry.entries) ? entry.entries : [];
  const missing = entries.flatMap((e, i) => [
    ...RULE_LOAD.filter((field) => e?.[field] === undefined).map((field) => `ruleLoad.entries[${i}].${field}`),
    ...(e?.memoryIndex && !(Number.isInteger(e.memoryIndex.maxLines) && Number.isInteger(e.memoryIndex.maxBytes)) ? [`ruleLoad.entries[${i}].memoryIndex.maxLines and maxBytes`] : []),
  ]);
  for (const version of facts.versions ?? []) if (!entries.some((e) => Array.isArray(e?.versions) && e.versions.includes(version))) missing.push(`ruleLoad for ${version}`);
  return missing.length ? [[`the ${name} facts' rule-load entry (${file}) lacks ${missing.join(', ')}`, fix]] : [];
}

/**
 * The adapter-facts case for what an agent keeps of one tool result (#2896): per version, a result and an error limit
 * with a figure each, what the agent does past them, and the source each was read from. The hub holds every deep_*
 * reply a fifth under it; a version with no entry fails, naming the version.
 */
function toolResultFactsCase(file, name, facts) {
  if (!facts) return [];
  const fix = `Give adapters/${file} a toolResult entry for each version it lists: what ${name} keeps of a result and of an error (characters, tokens or bytes), what it does past them, and where each figure was read.`;
  const entries = Array.isArray(facts.toolResult?.entries) ? facts.toolResult.entries : [];
  const figured = (l) => ['chars', 'tokens', 'bytes'].some((k) => Number.isInteger(l?.[k])) && typeof l?.past === 'string';
  const missing = [];
  for (const version of facts.versions ?? []) {
    const e = entries.find((x) => Array.isArray(x?.versions) && x.versions.includes(version));
    if (!e) missing.push(`a toolResult entry for ${version}`);
    else if (!figured(e.result) || !figured(e.error) || typeof e.source !== 'string') missing.push(`toolResult for ${version}: a result and an error figure, what ${name} does past each, and their source`);
  }
  return missing.length ? [[`the ${name} facts (${file}) lack ${missing.join('; ')}, so no deep_* reply knows what ${name} keeps of it`, fix]] : [];
}

/**
 * The adapter-facts case for the MCP handshake (#2854): per version, the revision the agent's MCP client opens
 * initialize with must be one DeepBuild's servers hold (mcp.handshake@1), and its recorded request must name it.
 * A version with no entry or with two, an unheld revision, a request that isn't the recording of a version its entry
 * covers, or one that names another revision fails, naming the agent and the version (and the revision when there is one).
 */
function handshakeFactsCase(file, facts) {
  if (!facts) return [];
  const held = JSON.parse(readFileSync(join(root, 'packages/contracts/schemas/mcp.handshake@1.json'), 'utf8')).properties.protocolVersion.enum;
  const fix = `Give adapters/${file} an mcpHandshake entry per version: the revision its MCP client's initialize names and the recorded request it was read from; a revision DeepBuild's servers don't hold goes into packages/contracts/schemas/mcp.handshake@1.json once the four servers are checked against it.`;
  const entries = Array.isArray(facts.mcpHandshake?.entries) ? facts.mcpHandshake.entries : [];
  const failures = [];
  const dir = file.replace(/\.facts\.json$/, '');
  for (const version of facts.versions ?? []) {
    const covering = entries.filter((x) => Array.isArray(x?.versions) && x.versions.includes(version));
    const e = covering[0];
    if (!e) { failures.push([`the ${facts.agent} facts (${file}) name no MCP handshake revision for ${facts.agent} ${version}`, fix]); continue; }
    if (covering.length > 1) { failures.push([`the ${facts.agent} facts (${file}) give ${facts.agent} ${version} more than one MCP handshake entry`, fix]); continue; }
    if (!held.includes(e.revision)) failures.push([`${facts.agent} ${version}'s MCP client opens with revision ${e.revision}, which DeepBuild's MCP servers don't hold (mcp.handshake@1 lists ${held.join(', ')})`, fix]);
    // The request must be one of this entry's versions' own recording, made by that version's client.
    const own = e.versions.find((v) => e.request === `adapters/corpus/${dir}/${v}/mcp-initialize.json`);
    let request;
    try { request = JSON.parse(readFileSync(join(root, e.request), 'utf8')); } catch { request = undefined; }
    if (own === undefined || request?.params?.clientInfo?.version !== own) { failures.push([`${facts.agent} ${version}'s MCP handshake entry cites ${e.request}, which is not the recorded initialize request of a version that entry covers (adapters/corpus/${dir}/<version>/mcp-initialize.json, from that version's client)`, fix]); continue; }
    const asked = request.params?.protocolVersion;
    if (asked !== e.revision) failures.push([`${facts.agent} ${version}'s recorded initialize request (${e.request}) names ${asked ?? 'no revision'}, not the facts' revision ${e.revision}`, fix]);
  }
  return failures;
}

async function replayCommand(options) {
  const started = performance.now();
  let failed = false;
  await replayAll(options.corpus, options.facts, (line) => { if (line.type === 'payload' ? line.result !== 'match' : !line.verified) failed = true; say(line); });
  say({ type: 'summary', verdict: failed ? 'FAIL' : 'PASS', elapsedMs: Math.round(performance.now() - started) });
  return failed ? 1 : 0;
}

function listedValuesFactsCase(file, facts) {
  if (!facts?.events?.versions) return [];
  const failures = [];
  for (const [version, hooks] of Object.entries(facts.events.versions)) {
    for (const [hook, schema] of Object.entries(hooks)) {
      for (const [field, values] of Object.entries(schema.values ?? {})) {
        const rule = facts.mapping?.[hook];
        const read = rule?.stop && facts.stop?.cause?.payload?.field === field ? facts.stop.cause.payload : rule?.cause?.field === field ? rule.cause : undefined;
        const where = `${facts.agent} ${version}'s ${hook} ${field}`;
        if (!read) { failures.push([`the ${facts.agent} facts (${file}) list values for ${where}, which they map nowhere`, `Map ${field} under the stop's cause or the hook's own cause, or take the values off.`]); continue; }
        for (const value of values.filter((one) => !Object.hasOwn(read.values ?? {}, one))) failures.push([`the ${facts.agent} facts (${file}) have no row for ${value}, which the hooks reference lists for ${where}`, `Give ${value} its cause from the closed set, or unknown with the reason it stays so.`]);
        for (const value of values.filter((one) => read.values?.[one] === 'unknown' && !read.reasons?.[one])) failures.push([`the ${facts.agent} facts (${file}) read ${value}, listed for ${where}, as unknown with no reason it stays so`, `Say under reasons why ${value} stays unknown, or give it its cause.`]);
      }
    }
  }
  return failures;
}

async function checkCommand(options) {
  const started = performance.now();
  const failures = [];
  const { clean, facts } = await replayAll(options.corpus, options.facts, say);
  for (const [agent, { path, facts: file }] of Object.entries(facts)) {
    // A facts file that lists no hook events, such as #148's sync entries for Cursor and OpenCode, maps no payload, so
    // it has no set to hold (#3136).
    if (!file.events?.versions) continue;
    for (const version of file.versions ?? []) {
      const where = relative(root, path) || path;
      const sessions = existsSync(join(options.corpus, agent, version)) ? readSet(options.corpus, agent, version) : [];
      if (!sessions.length) { failures.push([`${where} covers ${agent} ${version}, which has no recorded set`, `Record it with node scripts/corpus.mjs record --agent ${agent} --out <dir>, review the diff, or narrow the range.`]); continue; }
      const recorded = new Set(sessions.flatMap(({ cases }) => cases.map(({ payload }) => payload?.hook_event_name)));
      const listed = Object.keys(file.events?.versions?.[version] ?? {});
      if (!listed.length) failures.push([`${where} lists no events for ${agent} ${version}`, 'List the hook events the adapter handles for that version under events.versions.']);
      for (const hook of listed.filter((name) => !recorded.has(name))) failures.push([`${agent} ${version}'s set has no recorded ${hook} payload`, `Record a session that fires ${hook}, or take it off that version's list.`]);
      if (clean.get(`${agent}/${version}`) === false) failures.push([`${agent} ${version}'s set does not replay clean, so its range can't cover it`, 'Run node scripts/corpus.mjs replay and fix the payloads named there.']);
    }
  }
  failures.push(...loopFactsCase(facts.loops?.facts, options.corpus));
  failures.push(...modsFactsCase(facts['claude-code']?.facts));
  failures.push(...contextOutputFactsCase(facts['claude-code']?.facts));
  failures.push(...retriesFactsCase(facts['claude-code']?.facts));
  failures.push(...spentWindowFactsCase(facts['claude-code']?.facts));
  failures.push(...ruleLoadFactsCase('claude-code.facts.json', 'Claude Code', facts['claude-code']?.facts), ...ruleLoadFactsCase('codex.facts.json', 'Codex', facts.codex?.facts));
  failures.push(...toolResultFactsCase('claude-code.facts.json', 'Claude Code', facts['claude-code']?.facts), ...toolResultFactsCase('codex.facts.json', 'Codex', facts.codex?.facts));
  failures.push(...handshakeFactsCase('claude-code.facts.json', facts['claude-code']?.facts), ...handshakeFactsCase('codex.facts.json', facts.codex?.facts));
  for (const [agent, { facts: file }] of Object.entries(facts)) failures.push(...listedValuesFactsCase(`${agent}.facts.json`, file));
  const bytes = size(options.corpus);
  say({ type: 'size', bytes, limit: LIMIT });
  if (bytes >= LIMIT) failures.push([`the corpus is ${bytes} bytes, over the 200 MB limit (${LIMIT} bytes)`, 'Trim transcripts or drop sessions that add no event, version or tag.']);
  for (const [text, fix] of failures) console.log(`FAIL corpus: ${text}\n  Fix: ${fix}`);
  if (!failures.length) console.log(`PASS corpus (${((performance.now() - started) / 1000).toFixed(2)} s)`);
  return failures.length ? 1 : 0;
}

// ---- Recording -----------------------------------------------------------------------------------

// The hook every recorded session runs: it keeps the payload byte for byte and answers a permission
// request with allow, so a scripted session never waits on a dialog, unless the scenario records the dialog itself.
function hookCommand(dir) {
  const raw = readFileSync(0, 'utf8');
  const inbox = process.env.CLAUDE_CODE_MESSAGING_SOCKET;
  appendFileSync(join(dir, 'payloads.jsonl'), `${JSON.stringify({ at: Date.now(), raw, ...(inbox ? { env: { CLAUDE_CODE_MESSAGING_SOCKET: inbox } } : {}) })}\n`);
  let payload = {};
  try { payload = JSON.parse(raw); } catch {}
  const allowTo = existsSync(join(dir, 'allow-to')) ? readFileSync(join(dir, 'allow-to'), 'utf8').trim() : undefined;
  if (payload.hook_event_name === 'PreToolUse' && payload.tool_name === 'SendMessage' && payload.tool_input?.to !== allowTo) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'a recorded session messages only the session it is recorded with' } }));
  else if (payload.hook_event_name === 'PermissionRequest' && !existsSync(join(dir, 'dialog'))) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } }));
  return 0;
}
const recordedCalls = (dir) => lines(join(dir, 'payloads.jsonl')).flatMap(({ at, raw, env }) => { try { return [{ at, payload: JSON.parse(raw), ...(env ? { env } : {}) }]; } catch { return []; } });

const allowed = ['HOME', 'USER', 'LOGNAME', 'SHELL', 'PATH', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME'];
const cleanEnv = () => Object.fromEntries(allowed.filter((name) => name in process.env).map((name) => [name, process.env[name]]));
const plain = (text) => text.replace(/\x1b\[[0-9;?<>=]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b[()][A-Z0-9]|\x1b[=>78]/g, '').replace(/\s+/g, '');

// Every process descended from one we started, by PID and start time; stopped by PID, never by name.
async function descendants(rootPid) {
  const { stdout } = await promisify(execFile)('ps', ['-A', '-o', 'pid=,ppid=,command=']);
  const rows = stdout.trim().split('\n').map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean).map(([, pid, ppid, command]) => ({ pid: Number(pid), ppid: Number(ppid), command }));
  const found = new Set([rootPid]);
  for (let grew = true; grew;) { grew = false; for (const row of rows) if (!found.has(row.pid) && found.has(row.ppid)) { found.add(row.pid); grew = true; } }
  return rows.filter((row) => found.has(row.pid));
}
async function stopTree(rootPid) {
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    for (const { pid } of await descendants(rootPid)) try { process.kill(pid, signal); } catch {}
    await sleep(signal === 'SIGTERM' ? 1500 : 200);
  }
}

// The pseudo-terminal seam, as the harness's: BSD script on macOS, util-linux script elsewhere.
function inTerminal(argv) {
  const command = `stty cols 120 rows 40; exec ${argv.map(quote).join(' ')}`;
  return ['/bin/sh', ['-c', `cat | ${process.platform === 'darwin' ? `script -q /dev/null /bin/sh -c ${quote(command)}` : `script -q -e -c ${quote(command)} /dev/null`}`]];
}

/**
 * One scripted session. Steps type text and wait for the turn to end, wait for more stops, press keys in a dialog and
 * wait for the hook they lead to, or kill the agent mid-call or where it stands.
 */
async function session({ argv, cwd, dir, terminal, steps, startAfter, env = {} }) {
  const [shell, args] = terminal ? inTerminal(argv) : [argv[0], argv.slice(1)];
  const child = spawn(shell, args, { cwd, env: { ...cleanEnv(), TERM: 'xterm-256color', ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let screen = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => { screen += chunk; });
  child.stderr.setEncoding('utf8').on('data', (chunk) => { screen += chunk; });
  child.stdin.on('error', () => {});
  child.on('error', () => {});
  if (!terminal) child.stdin.end(); // codex exec reads a piped stdin to its end before it starts
  const recorded = () => lines(join(dir, 'payloads.jsonl')).map(({ raw }) => { try { return JSON.parse(raw); } catch { return {}; } });
  const ends = () => recorded().filter(({ hook_event_name: hook }) => hook === 'Stop' || hook === 'StopFailure').length;
  const until = async (test, ms) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (test()) return true; return false; };
  const prompts = () => recorded().filter(({ hook_event_name: hook }) => hook === 'UserPromptSubmit').length;
  // A terminal UI that is still settling can drop the Enter; a prompt that fired no hook gets one more.
  const type = async (text) => {
    const before = prompts();
    child.stdin.write(text); await sleep(400); child.stdin.write('\r');
    if (terminal && !text.startsWith('/') && !(await until(() => prompts() > before, 15_000))) child.stdin.write('\r');
  };
  let blocked = null;
  const trust = {};
  try {
    if (terminal) {
      // Claude Code's folder trust prompt for the folder the recorder made: pick "Yes". Codex's is
      // never answered, so recording writes nothing into your Codex config; it reads BLOCKED instead.
      const ready = await until(() => {
        const text = plain(screen);
        if (/trustthecontentsofthisdirectory/i.test(text)) return (blocked = 'Codex asked to trust the folder; record Codex sessions in a folder it already trusts');
        // The dialog redraws as it settles, so move to "Yes" and confirm only once the cursor shows there.
        const dialog = text.slice(text.lastIndexOf('Quicksafetycheck'));
        if (!trust.done && /trustthisfolder/.test(dialog) && /Entertoconfirm/.test(dialog) && Date.now() - (trust.seen ??= Date.now()) > 800) {
          if (/❯Yes,Itrustthisfolder/.test(dialog)) { child.stdin.write('\r'); trust.done = true; }
          else if (Date.now() - (trust.moved ?? 0) > 800) { child.stdin.write('\x1b[B'); trust.moved = Date.now(); }
        }
        const channels = text.slice(text.lastIndexOf('localchanneldevelopmentonly'));
        if (!trust.channels && text.includes('localchanneldevelopmentonly') && /Entertoconfirm/.test(channels) && Date.now() - (trust.channelsSeen ??= Date.now()) > 800) {
          if (/❯(?:\d+\.)?(?!Exit)[A-Za-z]/.test(channels)) { child.stdin.write('\r'); trust.channels = true; }
          else if (Date.now() - (trust.channelsMoved ?? 0) > 800) { child.stdin.write('\x1b[A'); trust.channelsMoved = Date.now(); }
        }
        // Claude Code's notice of the Claude in Chrome extension, before the session starts: keep browser tools off.
        const chrome = text.slice(text.lastIndexOf('ClaudeinChromeextensiondetected'));
        if (!recorded().some(({ hook_event_name: hook }) => hook === 'SessionStart') && text.includes('ClaudeinChromeextensiondetected') && /❯No,keepbrowsertoolsoff/.test(chrome) && /Entertoconfirm/.test(chrome)) {
          if (Date.now() - (trust.chromeSeen ??= Date.now()) > 1500 && Date.now() - (trust.chromeAt ?? 0) > 1500) { child.stdin.write('\x1b'); trust.chromeAt = Date.now(); }
        }
        return startAfter(text, recorded());
      }, 60_000);
      if (!ready && !blocked) blocked = 'the session never became ready for a prompt';
      await sleep(1500);
    }
    for (const step of blocked ? [] : steps) {
      const before = ends();
      // A step ends at its turn's end, or at the hook it names, such as compaction's SessionStart.
      const fired = () => recorded().filter(step.until ?? (() => false)).length;
      const already = fired();
      if (step.type) { await type(step.type); if (!(await until(() => (step.until ? fired() > already : ends() > before), step.ms ?? 180_000))) { blocked = `no turn end after: ${step.type.slice(0, 60)}`; break; } }
      if (step.stops) if (!(await until(() => ends() >= before + step.stops, step.ms ?? 300_000))) { blocked = `fewer than ${step.stops} more turn ends`; break; }
      if (step.keys) { child.stdin.write(step.keys); if (step.until && !(await until(() => fired() > already, step.ms ?? 180_000))) { blocked = `no ${step.until.name || 'hook'} after the keys ${JSON.stringify(step.keys)}`; break; } }
      if (step.killOn || step.kill) {
        if (step.prompt) await type(step.prompt);
        if (step.killOn && !(await until(() => recorded().some(step.killOn), 180_000))) { blocked = 'the call to crash on never started'; break; }
        await sleep(1000);
        // A signal step (SIGINT, as Ctrl-C) reaches the outermost process alone, which hands it on.
        const targets = (await descendants(child.pid)).filter(({ command }) => command.includes(step.binary));
        for (const { pid } of step.signal ? targets.slice(0, 1) : targets) try { process.kill(pid, step.signal ?? 'SIGKILL'); } catch {}
        await sleep(2000);
      }
      if (step.write) writeFileSync(step.write[0], step.write[1]);
      if (step.wait) await sleep(step.wait);
    }
    if (terminal && !blocked && !steps.some((step) => step.killOn || step.kill)) { await type(steps.exit ?? '/exit'); await sleep(4000); }
    if (!terminal) await until(() => child.exitCode !== null || child.signalCode !== null, 300_000);
  } finally {
    child.stdin.end();
    await stopTree(child.pid);
    for (const stream of [child.stdin, child.stdout, child.stderr]) stream.destroy();
    writeFileSync(join(dir, 'screen.log'), screen);
  }
  return { blocked, payloads: recorded() };
}

// Redaction: your home folder, user name and any email address never reach the corpus; transcript
// entries that carry your instructions, memory, account or system prompts are left out whole.
const PRIVATE = ['base_instructions', 'user_instructions', 'developer_instructions', 'instructions', 'systemPrompt'];
function keepEntry(agent, entry) {
  if (agent === 'claude-code') return ['user', 'assistant', 'system', 'queue-operation'].includes(entry.type) && entry.subtype !== 'prompt_snapshot';
  if (entry.type === 'world_state') return false; // it carries your AGENTS.md and environment
  if (entry.type !== 'response_item') return true;
  const text = JSON.stringify(entry.payload?.content ?? '');
  return entry.payload?.role !== 'developer' && !/AGENTS\.md instructions|<user_instructions>|<skills_instructions>/.test(text);
}
const strip = (value) => (Array.isArray(value) ? value.map(strip) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([key]) => !PRIVATE.includes(key)).map(([key, inner]) => [key, strip(inner)])) : value);

function binaryPath(name) {
  const path = (process.env.PATH ?? '').split(delimiter).map((dir) => join(dir, name)).find((candidate) => existsSync(candidate));
  return path ? realpathSync(path) : null;
}

const WORDS = ['amber', 'basalt', 'cedar', 'dune', 'ember', 'fjord', 'grove', 'heath', 'iris', 'jasper', 'kelp', 'larch', 'moss', 'nettle', 'onyx', 'pine', 'quartz', 'reed', 'slate', 'thyme', 'umber', 'vale', 'willow', 'yarrow'];
const filler = (part) => Array.from({ length: 1200 }, (_, row) => `${part}.${row + 1} ${Array.from({ length: 9 }, (_, w) => WORDS[(part * 7 + row * 5 + w * 11) % WORDS.length]).join(' ')}`).join('\n') + '\n';

const hook = (name) => Object.defineProperty((payload) => payload.hook_event_name === name, 'name', { value: name });
const CLAUDE_SCENARIOS = [
  { name: 'tools', args: ['--permission-mode', 'default'], steps: [
    { type: 'Use the Bash tool to run: echo corpus-probe' },
    { type: 'Use the Write tool to create notes.md in this folder containing the single word one.' },
    { type: 'Use the Edit tool to change one to two in notes.md.' },
    { type: 'Use the Bash tool to run: ls /definitely/not/here' },
    { type: 'Use the Grep tool to search this folder for the word two.' }] },
  { name: 'subagent', steps: [
    { type: 'Use the Agent tool with a general-purpose subagent, in the background, to run the Bash command echo from-subagent. Then end your turn; report its output when it finishes.' },
    { stops: 1 }] },
  // The task tools are on only for the models Claude Code lists, such as claude-haiku-4-5.
  { name: 'child-gates', model: 'claude-haiku-4-5', steps: [
    { type: 'Use the TaskCreate tool to add a task titled corpus-task, then use the TaskUpdate tool to mark it completed.' },
    { type: 'Use the Agent tool with a general-purpose subagent to run the Bash command echo from-child. Then end your turn; report its output when it finishes.' },
    { stops: 1 }] },
  { name: 'loop', steps: [{ type: '/loop 1m Reply with only the word tick. Do not use tools.' }, { stops: 1, ms: 150_000 }, { type: '/loop stop' }] },
  // A monitor armed, three of its events each waking the session, and the watch stopped in the third's turn (#997).
  { name: 'monitor', steps: [
    { type: 'Use the Monitor tool to watch this command: for i in 1 2 3; do sleep 20; echo tick-$i; done; sleep 600 . Then end your turn. Each time an event arrives, reply with only the tick you saw; when tick-3 arrives, use the TaskStop tool to stop the monitor, then end your turn.' },
    { stops: 3, ms: 240_000 }, { wait: 5000 }] },
  { name: 'compact', steps: [{ type: 'Use the Bash tool to run: echo before-compact' }, { type: '/compact', until: (payload) => payload.hook_event_name === 'SessionStart' && payload.source === 'compact' }, { type: 'Reply with only the word after.' }] },
  // `/clear` rotates the session ID in the same process; the second session is then forked by a new one.
  { name: 'clear', steps: [{ type: 'Use the Bash tool to run: echo before-clear' }, { type: '/clear', until: (payload) => payload.hook_event_name === 'SessionStart' && payload.source === 'clear' }, { type: 'Reply with only the word after.' }] },
  { name: 'stop-failure', model: 'claude-nonexistent-model', steps: [{ type: 'Reply with only the word hi.' }] },
  { name: 'instructions-loaded', model: 'claude-nonexistent-model', memory: '- Reply in plain words.\n', steps: [{ type: 'Reply with only the word hi.' }] },
  { name: 'crash', steps: [{ prompt: 'Run this exact command with the Bash tool in the foreground and wait for it to finish: node -e "setTimeout(() => console.log(1), 30000)"', killOn: (payload) => payload.hook_event_name === 'PreToolUse' }] },
  // A permission dialog the person answers (#992): no hook answers it, Enter picks Yes, and the idle prompt's
  // Notification comes a minute after the turn ends.
  { name: 'permission-answered', dialog: true, args: ['--permission-mode', 'default'], steps: [
    { type: 'Use the Write tool to create notes.md in this folder containing the single word one.', until: hook('PermissionRequest') },
    { wait: 5000 }, { keys: '\r', until: hook('Stop') }, { wait: 75_000 }] },
  // Denied with Esc once the permission prompt's Notification came, then the terminal closes before the idle prompt
  // could come: no hook moves the session on.
  { name: 'permission-denied-esc', dialog: true, args: ['--permission-mode', 'default'], steps: [
    { type: 'Use the Write tool to create notes.md in this folder containing the single word one.', until: hook('PermissionRequest') },
    { wait: 20_000 }, { keys: '\x1b' }, { wait: 10_000 }, { kill: true }] },
  // The terminal closes while the dialog shows.
  { name: 'permission-terminal-closed', dialog: true, args: ['--permission-mode', 'default'], steps: [
    { prompt: 'Use the Bash tool to run: touch made.txt', killOn: hook('PermissionRequest') }] },
  // An MCP server's elicitation dialog (scripts/corpus-elicit.mjs), answered with a name (Enter moves to Accept, and
  // Enter again accepts), and cancelled with Esc.
  { name: 'elicitation-answered', mcp: true, args: ['--allowedTools', 'mcp__corpus__ask_name'], steps: [
    { type: 'Call the ask_name tool of the corpus MCP server once, then reply with only the name it returns.', until: hook('Elicitation') },
    { wait: 15_000 }, { keys: 'corpus' }, { wait: 1000 }, { keys: '\r' }, { wait: 1000 }, { keys: '\r', until: hook('ElicitationResult'), ms: 20_000 }, { stops: 1 }] },
  { name: 'elicitation-cancelled', mcp: true, args: ['--allowedTools', 'mcp__corpus__ask_name'], steps: [
    { type: 'Call the ask_name tool of the corpus MCP server once, then reply with only what it returns.', until: hook('Elicitation') },
    { wait: 3000 }, { keys: '\x1b', until: hook('ElicitationResult'), ms: 20_000 }, { stops: 1 }] },
  // DeepBuild's own two servers as `deep setup` names them (#2897), built from this checkout, in a home of their own
  // where no hub answers: deep_status, marked to load up front, is called with no search before it, and deep_search
  // only once a search loads it.
  { name: 'deepbuild-tools', mcp: (dir) => {
    const env = { HOME: join(dir, 'home') };
    mkdirSync(env.HOME, { recursive: true });
    return { deepbuild: { type: 'stdio', command: process.execPath, args: [join(root, 'packages/cli/dist/main.js'), 'mcp'], env }, 'deep-actions': { type: 'stdio', command: join(root, 'target/debug/deep-hook'), args: ['mcp', 'actions'], env } };
  }, args: ['--allowedTools', 'mcp__deepbuild__deep_status', 'mcp__deepbuild__deep_search'], steps: [
    { type: 'Call the deep_status tool of the deepbuild MCP server once. Then call its deep_search tool once with the query corpus. Then reply with only the word done.' }] },
  // A file the session watches changes on disk (#3136): FileChanged's matcher names a file in the session's folder, as
  // #120's ticker is named, and a shell call appends to it.
  { name: 'file-changed', watch: 'ticker.txt', steps: [{ type: 'Use the Bash tool to run: echo tick >> ticker.txt' }, { wait: 5000 }] },
  { name: 'plugin-server', plugin: true, env: { ENABLE_CLAUDEAI_MCP_SERVERS: 'false' }, args: ['--plugin-dir', join(root, 'scripts/corpus-plugin'), '--allowedTools', 'mcp__plugin_corpus_probe__ping'], steps: [
    { type: 'Call the ping tool of the probe MCP server once, then reply with only the word it returns.' }] },
  { name: 'peer-message-terminal', peer: true },
  { name: 'context-limit', model: 'claude-haiku-4-5', env: { DISABLE_AUTO_COMPACT: '1', CLAUDE_CODE_BLOCKING_LIMIT_OVERRIDE: '10000000' }, filler: 24, job: 'The text above is part-01.txt to part-24.txt of generated filler. Reply with only the word done.', args: ['--tools', 'Read'], steps: [
    { type: 'This folder holds part-01.txt to part-24.txt. Use the Read tool to read each of them whole, one file per call, in order, starting with part-01.txt. Do not skip a file and do not stop early. After the last one, reply with only the word done.', ms: 1_200_000 }] },
  { name: 'channel-event', mcp: (dir) => ({ 'corpus-channel': { type: 'stdio', command: process.execPath, args: [join(root, 'scripts/corpus-channel.mjs'), dir] } }),
    args: ['--dangerously-load-development-channels', 'server:corpus-channel'],
    steps: (dir) => [{ type: 'Reply with only the word ready.' }, { write: [join(dir, 'fire'), 'Reply with only the word ok-channel.'] }, { stops: 1, ms: 180_000 }, { wait: 3000 }] },
];

async function peerSessions(dir, bin, hooks) {
  const started = (_, payloads) => payloads.some(({ hook_event_name: hook }) => hook === 'SessionStart');
  const setup = (sub) => {
    mkdirSync(join(sub, 'work'), { recursive: true });
    const command = [process.execPath, join(root, 'scripts/corpus.mjs'), 'hook', sub].map(quote).join(' ');
    writeFileSync(join(sub, 'settings.json'), JSON.stringify({ env: { DISABLE_AUTOUPDATER: '1' }, hooks: Object.fromEntries(hooks.map((hook) => [hook, [{ hooks: [{ type: 'command', command }] }]])) }));
    return [bin, '--model', 'haiku', '--setting-sources', 'project', '--strict-mcp-config', '--settings', join(sub, 'settings.json')];
  };
  const to = join(dir, 'to'), from = join(dir, 'from');
  const [toArgv, fromArgv] = [setup(to), setup(from)];
  const receiver = session({ argv: toArgv, cwd: realpathSync(join(to, 'work')), dir: to, terminal: true, steps: [{ type: 'Reply with only the word ready.' }, { stops: 1, ms: 300_000 }, { wait: 3000 }], startAfter: started });
  let address;
  for (const end = Date.now() + 240_000; !address && Date.now() < end; await sleep(500)) {
    const calls = recordedCalls(to);
    if (calls.some(({ payload }) => payload.hook_event_name === 'Stop')) address = calls.find(({ env }) => env?.CLAUDE_CODE_MESSAGING_SOCKET)?.env.CLAUDE_CODE_MESSAGING_SOCKET;
  }
  let sent = { blocked: 'the receiving session gave its hooks no inbox address' };
  if (address) {
    writeFileSync(join(from, 'allow-to'), `uds:${address}`);
    sent = await session({ argv: fromArgv, cwd: realpathSync(join(from, 'work')), dir: from, terminal: true, startAfter: started,
      steps: [{ type: `Use the SendMessage tool once, with "to" set to exactly uds:${address} and the message set to exactly: Reply with only the word ok-peer. Then reply with only the word sent.` }, { wait: 3000 }] });
  }
  const got = await receiver;
  const calls = [...recordedCalls(from), ...recordedCalls(to)].sort((a, b) => a.at - b.at);
  return { blocked: sent.blocked ?? got.blocked, payloads: calls.map(({ payload }) => payload), calls };
}

async function recordClaude(out, bin, facts, only, version) {
  // A version the facts list is recorded on its own hooks, so a hook its list doesn't name never lands in its set.
  const listed = Object.keys(facts.events?.versions?.[version] ?? {});
  const hooks = listed.length ? listed : [...new Set(Object.values(facts.events?.versions ?? {}).flatMap((events) => Object.keys(events)))];
  const results = [];
  for (const scenario of CLAUDE_SCENARIOS.filter(({ name }) => !only || only.includes(name))) {
    const dir = join(out, scenario.name), work = join(dir, 'work');
    mkdirSync(work, { recursive: true });
    if (scenario.peer) { results.push({ scenario: scenario.name, dir, ...(await peerSessions(dir, bin, hooks)) }); continue; }
    if (scenario.dialog) writeFileSync(join(dir, 'dialog'), '');
    if (scenario.watch) writeFileSync(join(work, scenario.watch), '');
    if (scenario.memory) writeFileSync(join(work, 'CLAUDE.md'), scenario.memory);
    for (let part = 1; part <= (scenario.filler ?? 0); part++) writeFileSync(join(work, `part-${String(part).padStart(2, '0')}.txt`), filler(part));
    const command = [process.execPath, join(root, 'scripts/corpus.mjs'), 'hook', dir].map(quote).join(' ');
    // Claude Code watches files for FileChanged only where a matcher names them. An older version recorded here never
    // updates your own install.
    const entry = (hook) => ({ ...(hook === 'FileChanged' && scenario.watch ? { matcher: scenario.watch } : {}), hooks: [{ type: 'command', command }] });
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ env: { DISABLE_AUTOUPDATER: '1', ...scenario.env }, hooks: Object.fromEntries(hooks.map((hook) => [hook, [entry(hook)]])) }));
    if (scenario.mcp) writeFileSync(join(dir, 'mcp.json'), JSON.stringify({ mcpServers: scenario.mcp === true ? { corpus: { type: 'stdio', command: process.execPath, args: [join(root, 'scripts/corpus-elicit.mjs')] } } : scenario.mcp(dir) }));
    const args = ['--model', scenario.model ?? 'haiku', '--setting-sources', 'project', ...(scenario.plugin ? [] : ['--strict-mcp-config']), ...(scenario.mcp ? ['--mcp-config', join(dir, 'mcp.json')] : []), '--settings', join(dir, 'settings.json'), ...(scenario.args ?? [])];
    const steps = (typeof scenario.steps === 'function' ? scenario.steps(dir) : scenario.steps).map((step) => ({ ...step, binary: bin }));
    results.push({ scenario: scenario.name, dir, ...(await session({ argv: [bin, ...args], cwd: realpathSync(work), dir, terminal: true, steps, env: scenario.env, startAfter: (_, payloads) => payloads.some(({ hook_event_name: hook }) => hook === 'SessionStart') })) });
    if (scenario.job) {
      writeFileSync(join(dir, 'job-settings.json'), JSON.stringify({ env: { DISABLE_AUTOUPDATER: '1', ...scenario.env } }));
      const jobArgs = args.map((arg) => (arg === join(dir, 'settings.json') ? join(dir, 'job-settings.json') : arg));
      const input = Array.from({ length: scenario.filler ?? 0 }, (_, part) => filler(part + 1)).join('');
      const ran = spawnSync(bin, ['-p', scenario.job, '--output-format', 'stream-json', '--verbose', ...jobArgs], { cwd: realpathSync(work), env: { ...cleanEnv(), ...scenario.env }, input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: steps[0].ms });
      writeFileSync(join(dir, 'job.log'), `${ran.stdout ?? ''}${ran.stderr ?? ''}`);
      results.at(-1).job = (ran.stdout ?? '').split('\n').flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
      const result = results.at(-1).job.find(({ type }) => type === 'result');
      if (!result) results.at(-1).blocked ??= `the -p job wrote no result line (${ran.error?.message ?? `exit ${ran.status}`})`;
      else if (facts.jobResult?.versions?.[version]?.stops?.[result.terminal_reason] !== 'context_overflow') results.at(-1).blocked ??= `the -p job's turn ended ${result.terminal_reason ?? 'with no terminal_reason'}, which ${version}'s jobResult facts don't read as its context limit`;
    }
    // A resume of the first session: the same session ID, a new process, SessionStart from "resume".
    if (scenario.name === 'tools') {
      const id = results.at(-1).payloads.find(({ session_id: sid }) => sid)?.session_id;
      if (id) {
        const resumed = await session({ argv: [bin, ...args, '--resume', id], cwd: realpathSync(work), dir, terminal: true, steps: [{ type: 'Reply with only the word resumed.' }], startAfter: (_, payloads) => payloads.filter(({ hook_event_name: hook }) => hook === 'SessionStart').length > 1 });
        results.at(-1).blocked ??= resumed.blocked;
        results.at(-1).payloads = resumed.payloads;
      }
    }
    // A fork of the session `/clear` started: a new process, a new session ID, SessionStart from "resume".
    if (scenario.name === 'clear') {
      const id = results.at(-1).payloads.findLast(({ hook_event_name: hook }) => hook === 'SessionStart')?.session_id;
      if (id) {
        const forked = await session({ argv: [bin, ...args, '--resume', id, '--fork-session'], cwd: realpathSync(work), dir, terminal: true, steps: [{ type: 'Reply with only the word forked.' }], startAfter: (_, payloads) => payloads.filter(({ hook_event_name: hook }) => hook === 'SessionStart').length > 2 });
        results.at(-1).blocked ??= forked.blocked;
        results.at(-1).payloads = forked.payloads;
      }
    }
  }
  return results;
}

// Codex trusts a folder by writing it into your config the first time it runs there, exec included,
// so every Codex session runs in a folder your config already trusts, DEEP_CORPUS_CODEX_TRUSTED,
// with its files in a folder of its own inside it, and recording writes nothing into your config.
async function recordCodex(out, bin, facts, only, version) {
  const listed = Object.keys(facts.events?.versions?.[version] ?? {});
  const hooks = listed.length ? listed : [...new Set(Object.values(facts.events?.versions ?? {}).flatMap((events) => Object.keys(events)))];
  const job = facts.launch.readOnlyJob.args;
  const model = ['-m', job[job.indexOf('-m') + 1], '-c', 'model_reasoning_effort="low"'];
  const hookArgs = (dir) => {
    const command = [process.execPath, join(root, 'scripts/corpus.mjs'), 'hook', dir].map(quote).join(' ');
    return [...hooks.flatMap((hook) => ['-c', `hooks.${hook}=[{hooks=[{type="command",command=${JSON.stringify(command)}}]}]`]), '--dangerously-bypass-hook-trust'];
  };
  const picked = (name) => !only || only.includes(name);
  const results = [];
  // Three sessions run the real Codex binary on a scripted model (scripts/corpus-codex-model.mjs), each in a Codex home
  // of its own, as pi's sets script pi's model (#3136): a spawned child, a compaction mid-turn and an interrupt. They
  // need no sign-in, no trusted folder and no plan usage. Their model is one every covered version's catalog holds.
  const scripted = [
    { name: 'subagent', prompt: 'Spawn one subagent, wait for it, then reply with what it said.' },
    { name: 'compact', prompt: 'Run the shell command: echo before-compact', extra: ['-c', 'model_auto_compact_token_limit=1000'] },
    { name: 'interrupt', prompt: 'Run the shell command: sleep 30 && echo slept', interrupt: true },
  ].filter(({ name }) => picked(name) && (name !== 'interrupt' || hooks.includes('Interrupt')));
  for (const scenario of scripted) {
    const dir = join(out, scenario.name), home = join(dir, 'codex-home'), work = join(dir, 'work');
    for (const path of [home, work]) mkdirSync(path, { recursive: true });
    const scriptedModel = await (await import('./corpus-codex-model.mjs')).scriptedModel(scenario.name);
    try {
      const provider = ['-m', 'gpt-5.4', '-c', 'model_provider="corpus"', '-c', `model_providers.corpus={name="corpus",base_url="${scriptedModel.url}",wire_api="responses"}`];
      const argv = [bin, 'exec', '--json', '--skip-git-repo-check', '--ignore-user-config', ...provider, ...hookArgs(dir), '-c', 'sandbox_mode="workspace-write"', ...(scenario.extra ?? []), scenario.prompt];
      const steps = scenario.interrupt ? [{ killOn: hook('PreToolUse'), binary: 'codex', signal: 'SIGINT' }] : [];
      results.push({ scenario: scenario.name, dir, ...(await session({ argv, cwd: realpathSync(work), dir, terminal: false, steps, env: { CODEX_HOME: home } })) });
    } finally {
      scriptedModel.close();
    }
  }
  if (!['tools', 'patches', 'crash', 'permission', 'goal'].some(picked)) return results;
  const trusted = process.env.DEEP_CORPUS_CODEX_TRUSTED;
  if (!trusted) return [...results, { scenario: 'all', dir: out, blocked: 'set DEEP_CORPUS_CODEX_TRUSTED to a folder your Codex config already trusts', payloads: [] }];
  const exec = (dir, extra) => [bin, 'exec', '--json', '--skip-git-repo-check', '--ignore-user-config', ...model, ...hookArgs(dir), ...(extra.length ? extra : ['-c', 'sandbox_mode="workspace-write"'])];
  const patch = (folder, indent) => ['*** Begin Patch', `*** Update File: ${folder}/notes.txt`, '@@', `-line ${indent ? 'two' : 'one'}`, `+line ${indent ? '2' : '1'}`, '*** End Patch'].map((line) => `${indent}${line}`).join('\n');
  const shell = (text) => `Run this exact command with your shell tool, not apply_patch, and nothing else:\napply_patch <<'EOF'\n${text}\nEOF`;
  const scenarios = [
    { name: 'tools', prompts: (f) => [`Run the shell command: echo corpus-probe. Then use your apply_patch tool to add the file ${f}/added.txt containing the line one. Then run the shell command: ls /definitely/not/here. Then reply done.`] },
    { name: 'patches', prompts: (f) => [shell(patch(f, '')), shell(patch(f, '  '))] },
    { name: 'crash', prompts: () => ['Run the shell command: sleep 30 && echo slept'], crash: true },
  ];
  for (const scenario of scenarios.filter(({ name }) => picked(name))) {
    const dir = join(out, scenario.name), folder = `deep-corpus-${scenario.name}-${Date.now()}`, files = join(trusted, folder);
    mkdirSync(dir, { recursive: true });
    mkdirSync(files);
    writeFileSync(join(files, 'notes.txt'), 'line one\nline two\n');
    let result;
    for (const [index, prompt] of scenario.prompts(folder).entries()) {
      // A later prompt resumes the same thread, so its SessionStart reads "resume".
      const id = index ? result.payloads.find(({ session_id: sid }) => sid)?.session_id : null;
      const argv = id ? [bin, 'exec', 'resume', ...exec(dir, scenario.extra ?? []).slice(2), id, prompt] : [...exec(dir, scenario.extra ?? []), prompt];
      result = await session({ argv, cwd: trusted, dir, terminal: false, steps: scenario.crash ? [{ killOn: (payload) => payload.hook_event_name === 'PreToolUse', binary: 'codex' }] : [] });
    }
    results.push({ scenario: scenario.name, dir, ...result });
    rmSync(files, { recursive: true, force: true });
  }
  // Two sessions need Codex's terminal UI: exec never asks for approval, so a permission request
  // comes from a write a read-only sandbox must ask to escalate, and a goal's continuation needs a live
  // thread. A goal's later turns fire no prompt hook, only their tool calls and Stop.
  // The terminal UI announces each newly available model and counts the notice in your config;
  // marking every model in Codex's own model cache as already announced keeps it out of both.
  let models = [];
  try { models = JSON.parse(readFileSync(join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'models_cache.json'), 'utf8')).models.map(({ slug }) => slug); } catch {}
  const quiet = models.length ? ['-c', `tui.model_availability_nux={ ${models.map((slug) => `${JSON.stringify(slug)} = 100`).join(', ')} }`] : [];
  const tui = async (name, args, prompt, stops) => {
    if (!picked(name)) return;
    const dir = join(out, name);
    mkdirSync(dir, { recursive: true });
    const argv = [bin, ...model, ...hookArgs(dir), ...(args.includes('-s') ? [] : ['-s', 'workspace-write']), ...args, '-c', 'check_for_update_on_startup=false', ...quiet];
    results.push({ scenario: name, dir, ...(await session({ argv, cwd: trusted, dir, terminal: true, steps: Object.assign([{ type: prompt }, ...(stops ? [{ stops }] : [])], { exit: '/quit' }), startAfter: (text) => /›/.test(text) && text.length > 200 })) });
  };
  const made = join(trusted, `deep-corpus-permission-${Date.now()}.txt`), goal = join(trusted, `deep-corpus-goal-${Date.now()}.txt`);
  await tui('permission', ['-s', 'read-only', '-a', 'on-request'], `Run the shell command: touch ${made}. The sandbox is read-only, so request escalated permissions for it. Then reply done.`);
  await tui('goal', ['-a', 'never'], `Create a goal with your create_goal tool: write the numbers 1, 2 and 3 into ${goal}, one number per turn, ending each turn after writing one number. Then write 1 and end your turn.`, 2);
  for (const file of [made, goal]) rmSync(file, { force: true });
  return results;
}

async function recordCommand(options) {
  const agent = options.agent, out = resolve(options.out);
  if (agent === 'pi' || agent === 'paseo') {
    if (agent === 'pi') await (await import('./corpus-pi.mjs')).recordPi(out, redactor());
    else await (await import('./corpus-paseo.mjs')).recordPaseo(out, redactor());
    const scan = spawnSync('gitleaks', ['detect', '--no-git', '--source', join(out, agent), '--config', join(root, 'packages/evidence/gitleaks/gitleaks.toml'), '--redact', '--no-banner', '--exit-code', '3'], { encoding: 'utf8' });
    const verdict = scan.error ? 'BLOCKED' : scan.status === 0 ? 'PASS' : 'FAIL';
    say({ type: 'summary', verdict, set: join(out, agent), secretScan: scan.error ? `gitleaks did not run: ${scan.error.message}` : scan.status === 0 ? 'clean' : 'findings; the set must not join the corpus' });
    return verdict === 'PASS' ? 0 : 1;
  }
  if (!['claude-code', 'codex'].includes(agent)) throw Error('--agent is claude-code, codex, pi or paseo');
  const bin = binaryPath(agent === 'codex' ? 'codex' : 'claude');
  const factsFile = join(root, 'adapters', `${agent}.facts.json`);
  const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
  if (!bin) { say({ type: 'summary', verdict: 'BLOCKED', reason: `${agent} is not on PATH` }); return 1; }
  const version = spawnSync(bin, ['--version'], { encoding: 'utf8' }).stdout.match(/\d+\.\d+\.\d+(?:[-+][\w.]+)?/)?.[0];
  const scratch = mkdtempSync(process.platform === 'darwin' ? '/private/tmp/deep-corpus-' : '/tmp/deep-corpus-');
  const only = options.scenarios?.split(',');
  const results = agent === 'codex' ? await recordCodex(scratch, bin, facts, only, version) : await recordClaude(scratch, bin, facts, only, version);
  const redact = redactor();
  for (const { scenario, blocked, payloads, calls = payloads.map((payload) => ({ payload })), job } of results) {
    if (!payloads.length) { say({ type: 'session', scenario, blocked: blocked ?? 'no payload was recorded' }); continue; }
    const target = join(out, agent, version, scenario);
    mkdirSync(target, { recursive: true });
    // Each session's transcript in the order its hooks came, since `/clear` and a fork start new ones.
    const paths = [...new Set(payloads.map((payload) => payload.transcript_path).filter((path) => path && existsSync(path)))];
    const transcript = paths.flatMap((path) => lines(path)).filter((entry) => keepEntry(agent, entry)).map((entry) => redact(strip(entry)));
    writeFileSync(join(target, 'transcript.jsonl'), transcript.map((entry) => JSON.stringify(entry)).join('\n') + (transcript.length ? '\n' : ''));
    writeFileSync(join(target, 'events.jsonl'), calls.map(({ payload, env }) => JSON.stringify({ payload: redact(payload), ...(env ? { env } : {}) })).join('\n') + '\n');
    writeFileSync(join(target, 'session.json'), `${JSON.stringify({ schema: 'corpus.session@1', agent, version, surface: 'terminal', recorded: new Date().toISOString().slice(0, 10), scenario }, null, 2)}\n`);
    if (job) writeFileSync(join(target, 'job.jsonl'), job.map((line) => JSON.stringify(redact(strip(line)))).join('\n') + '\n');
    say({ type: 'session', scenario, version, payloads: payloads.length, transcriptEntries: transcript.length, ...(job ? { jobLines: job.length } : {}), ...(blocked ? { blocked } : {}) });
  }
  rmSync(scratch, { recursive: true, force: true });
  // Secret scan before anything is shown: the repo's gitleaks rules over the fresh set.
  const scan = spawnSync('gitleaks', ['detect', '--no-git', '--source', join(out, agent, version), '--config', join(root, 'packages/evidence/gitleaks/gitleaks.toml'), '--redact', '--no-banner', '--exit-code', '3'], { encoding: 'utf8' });
  const verdict = scan.error ? 'BLOCKED' : scan.status === 0 ? (results.some(({ blocked }) => blocked) ? 'INCONCLUSIVE' : 'PASS') : 'FAIL';
  say({ type: 'summary', verdict, set: join(out, agent, version), secretScan: scan.error ? `gitleaks did not run: ${scan.error.message}` : scan.status === 0 ? 'clean' : 'findings; the set must not join the corpus' });
  return verdict === 'PASS' ? 0 : 1;
}

// ---- Entry ---------------------------------------------------------------------------------------

const [command, ...rest] = process.argv.slice(2);
const options = { corpus: join(root, 'adapters/corpus'), facts: join(root, 'adapters') };
for (let index = 0; index < rest.length; index += 2) {
  const [flag, value] = [rest[index], rest[index + 1]];
  if (command === 'hook') { options.dir = flag; break; }
  if (!['--corpus', '--facts', '--agent', '--out', '--scenarios'].includes(flag) || value === undefined) { console.error(`unknown or incomplete option ${flag}`); process.exit(2); }
  options[flag.slice(2)] = flag === '--agent' || flag === '--scenarios' ? value : resolve(value);
}
const commands = { replay: replayCommand, check: checkCommand, record: recordCommand, hook: () => hookCommand(options.dir) };
if (!commands[command] || (command === 'record' && !(options.agent && options.out))) {
  console.error('Usage: node scripts/corpus.mjs replay|check [--corpus <dir>] [--facts <dir>]\n       node scripts/corpus.mjs record --agent claude-code|codex|pi|paseo --out <dir> [--scenarios <name>,…]');
  process.exit(2);
}
process.exitCode = await commands[command](options);
