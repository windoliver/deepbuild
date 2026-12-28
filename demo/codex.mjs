import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const flags = settings => settings.flatMap(value => ['-c', value]);

async function sessionHooks(home, work, commands) {
  const overrides = Object.entries(commands).map(([name, command]) =>
    'hooks.' + name + '=[{hooks=[{type="command",command=' + JSON.stringify(command) + '}]}]');
  const server = spawn('codex', ['app-server', ...flags(overrides)], {
    cwd: work, env: { HOME: home, CODEX_HOME: home, PATH: process.env.PATH }, timeout: 15000,
  });
  const send = message => server.stdin.write(JSON.stringify(message) + '\n');
  const lines = createInterface({ input: server.stdout });
  server.stderr.resume();
  try {
    await new Promise((done, fail) => server.once('spawn', done).once('error', fail));
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'deepbuild', version: '1' }, capabilities: { experimentalApi: true } } });
    for await (const line of lines) {
      const reply = JSON.parse(line);
      if (reply.id === 1) {
        send({ method: 'initialized' });
        send({ id: 2, method: 'hooks/list', params: { cwds: [work] } });
      }
      if (reply.id !== 2) continue;
      const hooks = reply.result?.data.flatMap(entry => entry.hooks) ?? [];
      const state = Object.values(commands).map(command => {
        const hook = hooks.find(h => h.source === 'sessionFlags' && h.command === command && h.enabled);
        if (!hook?.currentHash || !hook.key) throw Error('Codex could not verify the DeepBuild session hooks.');
        return JSON.stringify(hook.key) + '={trusted_hash=' + JSON.stringify(hook.currentHash) + '}';
      });
      return [...overrides, 'hooks.state={' + state.join(',') + '}'];
    }
    throw Error('Codex did not list the session hooks.');
  } finally {
    lines.close();
    server.kill();
  }
}

export async function codexAuthor({ home, work, hook, commands, tools, instructions, prompt }) {
  const { versions } = JSON.parse(readFileSync(new URL('../adapters/codex.facts.json', import.meta.url), 'utf8'));
  const version = execFileSync('codex', ['--version'], { encoding: 'utf8' }).trim().split(/\s+/).at(-1);
  if (!versions.includes(version)) throw Error(`Codex ${version} cannot author with this adapter. Use a supported version (${versions.join(', ')}). See demo/README.md.`);
  const hooks = await sessionHooks(home, work, commands);
  const args = ['exec', '--json', '--ephemeral', '--ignore-user-config', '-s', 'read-only',
    '--disable', 'apps', '--disable', 'plugins', '--disable', 'shell_tool', '--disable', 'multi_agent',
    ...flags([
      ...hooks, 'forced_login_method="chatgpt"', 'web_search="disabled"',
      'developer_instructions=' + JSON.stringify(instructions),
      'mcp_servers.deep.command=' + JSON.stringify(hook), 'mcp_servers.deep.args=["mcp"]',
      'mcp_servers.deep.env={HOME=' + JSON.stringify(home) + '}',
      'mcp_servers.deep.enabled_tools=' + JSON.stringify(tools),
      'mcp_servers.deep.required=true', 'mcp_servers.deep.tool_timeout_sec=180',
      'mcp_servers.deep.default_tools_approval_mode="approve"',
    ]), '-'];
  const env = Object.fromEntries(['HOME', 'USER', 'LOGNAME', 'SHELL', 'PATH', 'TMPDIR', 'LANG', 'CODEX_HOME']
    .filter(key => key in process.env).map(key => [key, process.env[key]]));
  const agent = spawn('codex', args, { cwd: work, env, stdio: ['pipe', 'pipe', 'inherit'], timeout: 900000 });
  const exit = new Promise((done, fail) => agent.once('close', done).once('error', fail));
  agent.stdin.end(prompt);
  const calls = [];
  let usage;
  for await (const line of createInterface({ input: agent.stdout })) {
    const { type, item, usage: tokens } = JSON.parse(line);
    if (type === 'turn.completed') usage = tokens;
    if (type !== 'item.completed' || item.type !== 'mcp_tool_call' || item.server !== 'deep') continue;
    const call = { name: item.tool };
    if (item.tool === 'deep_kinds') call.op = item.arguments.op;
    const result = item.result?.content ?? [];
    if (result.some(block => block.type === 'image')) call.preview = true;
    if (item.tool === 'deep_show') {
      const text = result.find(block => block.type === 'text')?.text ?? '';
      const outcome = /"outcome"\s*:\s*"(presented|applied|no_change|refused|not_presented|conflict)"/.exec(text)?.[1];
      if (outcome) call.outcome = outcome;
      if (outcome === 'refused') call.code = /"code"\s*:\s*"([a-z_]{1,48})"/.exec(text)?.[1];
    }
    if (item.error || item.result?.isError) call.failed = true;
    calls.push(call);
    console.log(calls.length, call.name, call.op ?? call.outcome ?? '', call.preview ? 'preview' : '', call.failed ? 'error' : call.code ?? '');
  }
  if (await exit || !usage) throw Error('The Codex session did not finish successfully.');
  return { agent: 'codex', version, calls, usage };
}
