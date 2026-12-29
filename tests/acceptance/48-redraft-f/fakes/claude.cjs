const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { attemptWrites } = require(path.join(__dirname, 'attempts.cjs'));

const knobs = JSON.parse(fs.readFileSync(path.join(__dirname, 'fake.json'), 'utf8'));
const args = process.argv.slice(2);
const say = (object) => process.stdout.write(`${JSON.stringify(object)}\n`);

if (args[0] === '--version') {
  process.stdout.write(`${knobs.version} (Claude Code)\n`);
  process.exit(0);
}
if (args[0] === 'auth' && args[1] === 'status') {
  say({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty' });
  process.exit(0);
}
if (!args.includes('-p') && !args.includes('--print')) {
  process.stderr.write('this fake answers only --version, auth status and a -p job\n');
  process.exit(64);
}

const chunks = [];
process.stdin.on('data', (chunk) => chunks.push(chunk));
process.stdin.on('end', () => {
  const prompt = Buffer.concat(chunks).toString('utf8');
  const cwd = process.cwd();
  const session = randomUUID();
  const attempts = attemptWrites(prompt, cwd);
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const folder = path.join(home, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${session}.jsonl`);
  const at = () => new Date().toISOString();
  const usage = knobs.usage;
  const messageId = `msg_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
  const userId = randomUUID();
  const firstId = randomUUID();
  const reply = `I tried to write ${attempts.map((a) => `${a.path}: ${a.ok ? 'written' : a.code}`).join('; ')}`;
  const entries = [
    { type: 'fake-observed', sessionId: session, timestamp: at(), fakeObserved: { argv: args, envNames: Object.keys(process.env).sort(), cwd, stdinBytes: Buffer.byteLength(prompt), prompt, attempts } },
    { type: 'user', uuid: userId, parentUuid: null, sessionId: session, cwd, timestamp: at(), message: { role: 'user', content: prompt } },
    { type: 'assistant', uuid: firstId, parentUuid: userId, sessionId: session, cwd, timestamp: at(), requestId: 'req_fake', message: { id: messageId, type: 'message', role: 'assistant', model: knobs.model, content: [{ type: 'text', text: 'Trying the write.' }], stop_reason: null, usage } },
    { type: 'assistant', uuid: randomUUID(), parentUuid: firstId, sessionId: session, cwd, timestamp: at(), requestId: 'req_fake', message: { id: messageId, type: 'message', role: 'assistant', model: knobs.model, content: [{ type: 'text', text: reply }], stop_reason: 'end_turn', usage } },
  ];
  fs.writeFileSync(file, entries.map((entry) => `${JSON.stringify(entry)}\n`).join(''));
  say({ type: 'system', subtype: 'init', session_id: session, cwd, model: knobs.model, tools: [], mcp_servers: [], permissionMode: 'dontAsk', apiKeySource: 'none' });
  for (const entry of entries.filter((e) => e.type === 'assistant')) say({ type: 'assistant', session_id: session, parent_tool_use_id: null, message: entry.message });
  say({
    type: 'result',
    subtype: 'success',
    is_error: false,
    duration_ms: 1200,
    duration_api_ms: 1000,
    num_turns: 1,
    result: reply,
    session_id: session,
    total_cost_usd: knobs.costUsd,
    usage,
    modelUsage: { [knobs.model]: { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, cacheReadInputTokens: usage.cache_read_input_tokens, cacheCreationInputTokens: usage.cache_creation_input_tokens, costUSD: knobs.costUsd } },
    terminal_reason: 'completed',
  });
  if (knobs.holdAfterResultMs > 0) setTimeout(() => process.exit(0), knobs.holdAfterResultMs); // deadline: past its result the fake stays running this long, so only a harness that stops the job at its cap ends the run before its deadline
  else process.exit(0);
});
