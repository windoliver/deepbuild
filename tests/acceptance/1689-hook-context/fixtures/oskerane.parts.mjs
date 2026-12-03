import { shipped } from '../../../../packages/adapters/dist/unchecked.js';

const { facts, mapHook, ...parts } = shipped().get('codex');

export default {
  ...parts,
  contextReply: (event, text) => ({ exit: 0, stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } }), stderr: '' }),
};
