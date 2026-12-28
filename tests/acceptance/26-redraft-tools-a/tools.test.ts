import { afterEach, describe, expect, test } from 'vitest';
import { agentWorld, callTool, claimArgs, cleanup, Conn, designTools, listTools, sampleArgs, valueOf } from '../26/helpers.ts';
import { commandLineFields, markerIn, ranAfterSettling, shellCommandTouching, UNLISTED_TOOLS } from './helpers.ts';

describe('#26.e335d28b (redraft a) every tool is allowlisted, and none takes free-form shell input', () => {
  afterEach(cleanup);

  test('#26.e335d28b (redraft a) deep mcp lists only tools the design names, each once, and deep mcp and the hub refuse any other tool name, running nothing', async () => {
    const world = await agentWorld();
    const marker = markerIn(world.tmp);
    const command = shellCommandTouching(marker);

    const listed = (await listTools(world.agent)).map((tool) => tool.name);
    const allowed = designTools();
    expect(listed.filter((name) => !allowed.has(name)), `tools deep mcp lists that the design's MCP tools row doesn't name (it names ${[...allowed].join(', ')})`).toEqual([]);
    expect(listed.filter((name, i) => listed.indexOf(name) !== i), 'tools deep mcp lists twice').toEqual([]);

    for (const name of UNLISTED_TOOLS) {
      const outcome = await callTool(world.agent, name, { command });
      expect(outcome.isError, `deep mcp served ${name}, a tool the design doesn't name: ${JSON.stringify(outcome.reply).slice(0, 800)}`).toBe(true);
    }

    const { conn, answer } = await Conn.open(world.hub.socket, { hello: 'mcp', cwd: world.wt.path });
    try {
      expect(String(answer?.role), `the hub refused the mcp hello: ${JSON.stringify(answer)}`).toMatch(/^mcp/);
      for (const name of UNLISTED_TOOLS) {
        const reply = await conn.call('mcp.call', { tool: name, arguments: { command } });
        expect(reply.result, `the hub's mcp.call served ${name}, a tool the design doesn't name: ${JSON.stringify(reply).slice(0, 800)}`).toBeUndefined();
        expect(reply.error, `the hub's mcp.call gave ${name} no refusal: ${JSON.stringify(reply).slice(0, 800)}`).toBeDefined();
      }
    } finally {
      conn.close();
    }

    expect(await ranAfterSettling(marker), `a call to ${UNLISTED_TOOLS.join(' or ')} ran its command: ${marker} exists`).toBe(false);
  }, 240_000);

  test('#26.e335d28b (redraft a) no tool has a command-line field, deep_run refuses a shell command for its check, and a shell command in every string field of every tool runs nothing', async () => {
    const world = await agentWorld();
    const marker = markerIn(world.tmp);
    const command = shellCommandTouching(marker);
    const tools = await listTools(world.agent);

    expect(commandLineFields(tools), 'input fields named for a command line').toEqual([]);

    const claimed = valueOf(await callTool(world.agent, 'deep_claim', claimArgs({ commit: world.wt.commit })), 'deep_claim');
    const claim = typeof claimed?.claim === 'string' ? claimed.claim : `claim:${String(claimed?.event)}`;
    const run = await callTool(world.agent, 'deep_run', { check: command, claim });
    expect(run.isError, `deep_run took a shell command as its check: ${JSON.stringify(run.reply).slice(0, 800)}`).toBe(true);
    expect(await ranAfterSettling(marker), `deep_run ran the shell command it was given as its check: ${marker} exists`).toBe(false);

    const swept = await Promise.all(tools.map(async (tool) => ({ tool: tool.name, outcome: await callTool(world.agent, tool.name, sampleArgs(tool.inputSchema, command), 110_000) })));
    expect(await ranAfterSettling(marker), `a tool ran a shell command given in its string fields: ${marker} exists; the calls: ${swept.map((s) => `${s.tool} ${s.outcome.isError ? 'refused' : 'answered'}`).join(', ')}`).toBe(false);
  }, 300_000);
});
