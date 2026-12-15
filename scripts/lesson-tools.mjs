export const lessonTools = ['deep_show', 'deep_kinds', 'deep_claim', 'deep_run'];

const outcomes = ['presented', 'applied', 'refused', 'passed', 'failed', 'running', 'ran_nothing', 'invalid', 'inconclusive', 'blocked'];
const refusals = ['unavailable', 'not_found', 'unconfirmed', 'invalid_arguments', 'ref_unresolved', 'out_of_range', 'unknown_tool', 'too_large', 'timeout'];

export function lessonCalls(entries, enabled) {
  const calls = new Map();
  for (const { type, message } of entries) {
    if (!Array.isArray(message?.content)) continue;
    for (const block of message.content) {
      if (type === 'assistant' && block?.type === 'tool_use' && typeof block.id === 'string') {
        const tool = lessonTools.find(name => block.name === 'mcp__deep__' + name);
        if (!tool) continue;
        const call = { tool, outcome: 'unanswered' };
        if (tool === 'deep_show' && typeof block.input?.document === 'string') call.documentBytes = Buffer.byteLength(block.input.document);
        calls.set(block.id, call);
      }
      if (type !== 'user' || block?.type !== 'tool_result') continue;
      const call = calls.get(block.tool_use_id);
      if (!call) continue;
      const text = Array.isArray(block.content) ? block.content.find(part => part?.type === 'text')?.text : block.content;
      call.outcome = block.is_error ? 'error' : 'returned';
      if (typeof text !== 'string') continue;
      call.replyBytes = Buffer.byteLength(text);
      let reply;
      try { reply = JSON.parse(text); } catch { continue; }
      if (refusals.includes(reply?.code)) call.outcome = reply.code;
      else if (!block.is_error && outcomes.includes(reply?.outcome)) call.outcome = reply.outcome;
    }
  }
  return { enabled, calls: [...calls.values()] };
}
