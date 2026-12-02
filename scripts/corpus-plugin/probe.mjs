// The stdio MCP server the corpus recorder's fixture plugin bundles (#3458): one tool, ping, which reads nothing,
// changes nothing and returns the word pong. Newline-delimited JSON-RPC, no dependencies.
import { createInterface } from 'node:readline';

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

createInterface({ input: process.stdin }).on('line', (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.method === 'initialize') send({ id: message.id, result: { protocolVersion: message.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'probe', version: '1.0.0' } } });
  else if (message.method === 'tools/list') send({ id: message.id, result: { tools: [{ name: 'ping', description: 'Returns the word pong.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } }] } });
  else if (message.method === 'tools/call') send({ id: message.id, result: { content: [{ type: 'text', text: 'pong' }] } });
  else if (message.method === 'ping') send({ id: message.id, result: {} });
  else if (message.id !== undefined && message.method) send({ id: message.id, error: { code: -32601, message: `no method ${message.method}` } });
});
