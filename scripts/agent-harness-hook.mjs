// The hooks agent-harness.mjs installs through a session's --settings: `event` records each payload,
// `hold` answers the first Stop with decision: block, and `wake` is the asyncRewake waiter that exits 2
// a few seconds after the first Stop, so the idle session wakes. The answer stays in a file, never on
// a command line the transcript could show before it is delivered.
import { appendFileSync, closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [mode, dir] = process.argv.slice(2);
const input = JSON.parse(readFileSync(0, 'utf8'));
if (mode === 'document') {
  if (input.hook_event_name !== 'PreToolUse' || input.tool_name !== 'mcp__deep__deep_show' || input.tool_input?.document !== '@piece.json') process.exit(0);
  try {
    const fd = openSync(join(dir, 'piece.json'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (!fstatSync(fd).isFile()) throw Error();
      const updatedInput = { ...input.tool_input, document: readFileSync(fd, 'utf8') };
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput } }));
    } finally { closeSync(fd); }
  } catch {
    process.stderr.write('Use a regular piece.json in the session folder.\n');
    process.exitCode = 2;
  }
} else {
  const events = join(dir, 'events.jsonl');
  const stops = () => readFileSync(events, 'utf8').split('\n').filter((line) => line.includes('"hook_event_name":"Stop"')).length;
  appendFileSync(events, `${JSON.stringify({ mode, at: Date.now(), ...input })}\n`);
  const answer = () => readFileSync(join(dir, 'answer.txt'), 'utf8');

  if (mode === 'hold' && input.hook_event_name === 'Stop' && !input.stop_hook_active && stops() === 1)
    process.stdout.write(JSON.stringify({ decision: 'block', reason: answer() }));
  if (mode === 'wake' && input.hook_event_name === 'Stop' && stops() === 1) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    process.stderr.write(answer());
    process.exit(2);
  }
}
