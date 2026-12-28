import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { codexAuthor } from './codex.mjs';
import { GALLERY_START } from '../scripts/skill.mjs';

const demo = import.meta.dirname;
const root = resolve(demo, '..');
const cli = join(root, 'packages/cli/dist/main.js');
const hook = join(root, 'target/debug/deep-hook');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => readFileSync(path, 'utf8');
const save = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
const codex = process.argv[2] === '--codex';
const prompt = process.argv.slice(codex ? 3 : 2).join(' ').trim();
if (!prompt) throw Error('Give a prompt. To play the saved example, use node demo/play.mjs.');
const home = realpathSync(mkdtempSync(join(tmpdir(), 'deep-demo-')));
const work = join(home, 'work');
const store = join(home, '.deepbuild');
const quote = s => "'" + s.replaceAll("'", "'\\''") + "'";

async function presentation() {
  const socket = connect(join(store, 'hub.sock'));
  const lines = createInterface({ input: socket })[Symbol.asyncIterator]();
  const next = async () => JSON.parse((await lines.next()).value);
  const send = body => socket.write(JSON.stringify({ v: 1, ...body }) + '\n');
  try {
    await next();
    send({ hello: 'cli', token: read(join(store, 'control.token')).trim() });
    if (!(await next()).role) throw Error('The hub refused the reader.');
    let after = 0, last;
    for (;;) {
      const id = 'events.read#' + after;
      send({ id, method: 'events.read', params: { after, limit: 1000 } });
      let reply;
      do { reply = await next(); } while (reply.id !== id);
      const events = reply.result.events;
      if (!events.length) break;
      for (const e of events) {
        if (e.kind !== 'doc.patched' || e.data.writer !== 'agent') continue;
        if (!last || e.data.doc === last.doc) last = e.data;
      }
      after = events.at(-1).log_pos;
    }
    if (!last) throw Error('No document was presented.');
    const { hash, rev } = last;
    const bytes = readFileSync(join(store, 'evidence', hash.slice(0, 2), hash.slice(2)));
    if (sha(bytes) !== hash) throw Error('The presented document failed its hash check.');
    const piece = JSON.parse(bytes);
    delete piece.id;
    delete piece.layers;
    for (const item of Object.values(piece.items)) delete item.layer;
    return { piece, hash, rev };
  } finally {
    socket.destroy();
  }
}

const instructions = [
  'You are authoring inside DeepBuild. Work from the user’s request and choose sensible defaults for details they leave open.',
  GALLERY_START,
  'Start with the gallery before doing a wider registry search. When an example fits, open it directly. Read the patches guide and adapt the teaching and wording to the reader.',
  'The host exports the latest revision of the first document you present. Revise it in place. Separate documents are scratch copies for testing.',
  'Use only DeepBuild canvas primitives and installed assets. Choose a coherent look, composed views, useful interactions and readable type.',
  'Expect presented for a new document and applied for an edit. Preview a revision with deep_show by passing doc, rev, t and include ["pixels"] without a document or patch. Inspect the opening, action and result. Fix visible mistakes before finishing. No code, external media or music.',
].join(' ');
const tools = ['deep_kinds', 'deep_show', 'deep_query', 'deep_status'];

async function author() {
  const commands = {};
  const adapter = codex ? 'codex' : 'claude-code';
  const events = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop', 'SessionEnd'];
  if (!codex) events.push('PostToolUseFailure');
  for (const name of events) {
    commands[name] = 'export HOME=' + quote(home) + '; exec ' + quote(hook) + ' ' + adapter + ' ' + name;
  }
  if (codex) return codexAuthor({ home, work, hook, commands, tools, instructions, prompt });
  const hooks = Object.fromEntries(events.map(name => [name, [{ hooks: [{ type: 'command', command: commands[name] }] }]]));
  const settings = join(home, 'settings.json');
  const config = join(home, 'mcp.json');
  save(settings, { hooks });
  save(config, { mcpServers: { deep: { type: 'stdio', command: hook, args: ['mcp'], env: { HOME: home } } } });
  const allowed = tools.map(t => 'mcp__deep__' + t).join(',');
  const agent = spawn('claude', ['-p', '--restricted', '--no-session-persistence', '--strict-mcp-config',
    '--mcp-config', config, '--settings', settings, '--tools', allowed, '--allowedTools', allowed,
    '--model', 'opus', '--max-budget-usd', '9', '--output-format', 'stream-json', '--verbose',
    '--append-system-prompt', instructions],
    { cwd: work, stdio: ['pipe', 'pipe', 'inherit'] });
  const exit = new Promise((done, fail) => agent.once('exit', done).once('error', fail));
  agent.stdin.end(prompt);
  const calls = [];
  let result;
  for await (const line of createInterface({ input: agent.stdout })) {
    const e = JSON.parse(line);
    if (e.type === 'result') {
      result = e;
      console.log('Reported usage estimate', e.total_cost_usd);
    }
    if (e.type === 'user' && Array.isArray(e.message?.content)) {
      for (const t of e.message.content) {
        if (t.type !== 'tool_result') continue;
        const text = Array.isArray(t.content) ? t.content.find(part => part.type === 'text')?.text : t.content;
        const code = /"code"\s*:\s*"([a-z_]{1,48})"/.exec(text)?.[1];
        const outcome = /"outcome"\s*:\s*"(presented|applied|no_change|refused|not_presented|conflict)"/.exec(text)?.[1];
        if (t.is_error || outcome) console.log(t.is_error ? 'Tool error' : outcome, code ?? '');
      }
    }
    if (e.type !== 'assistant') continue;
    for (const t of e.message.content) if (t.type === 'tool_use') {
      const call = { name: t.name };
      if (t.name === 'mcp__deep__deep_kinds') call.op = t.input.op;
      calls.push(call);
      console.log(calls.length, call.name, call.op ?? '');
    }
  }
  if (await exit || result?.subtype !== 'success' || result.is_error) throw Error('The session did not finish successfully: ' + (result?.subtype ?? 'no result'));
  return { calls, costEstimate: result.total_cost_usd };
}

async function saveApp(session) {
  const { piece, hash, rev } = await presentation();
  const out = join(demo, 'dist');
  mkdirSync(out, { recursive: true });
  const dir = mkdtempSync(join(out, 'app-'));
  writeFileSync(join(dir, 'prompt.txt'), prompt + '\n');
  save(join(dir, 'piece.json'), piece);
  save(join(dir, 'session.json'), { hash, rev, ...session, piece: sha(read(join(dir, 'piece.json'))) });
  console.log('Saved ' + dir + ' at revision ' + rev);
  return dir;
}

let hub;
let dir;
try {
  mkdirSync(work);
  execFileSync('git', ['init', '-q'], { cwd: work });
  hub = spawn(process.execPath, [cli, 'hub', 'run', '--root', store], { cwd: root, env: { HOME: home, PATH: process.env.PATH, TMPDIR: tmpdir() }, stdio: ['ignore', 'pipe', 'inherit'] });
  const lines = createInterface({ input: hub.stdout });
  const ready = await lines[Symbol.asyncIterator]().next();
  if (ready.done || !JSON.parse(ready.value).ready) throw Error('DeepBuild hub did not start.');
  dir = await saveApp(await author());
} finally {
  if (hub?.exitCode === null && !hub.signalCode) {
    const closed = new Promise(done => hub.once('close', done));
    hub.kill('SIGTERM');
    await closed;
  }
  rmSync(home, { recursive: true, force: true });
}
execFileSync(process.execPath, [join(demo, 'build.mjs'), dir], { stdio: 'inherit' });
