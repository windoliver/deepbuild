import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';

const CALLS = { still: 'npm run migrate', computes: 'npm run simulate', asks: 'npm run release' };

export async function goQuiet({ behavior, issue, dir, log, step, hook, writeFile, stop }) {
  if (behavior === 'spent') {
    log.hanging = Date.now();
    await hook('StopFailure', { prompt_id: randomUUID(), error: 'rate_limit', last_assistant_message: "You've hit your session limit." });
    step('stopped at the plan window');
    return;
  }
  const notes = `notes for #${issue}: ${randomBytes(8).toString('hex')}\n`;
  await writeFile(`notes-${issue}.txt`, notes);
  log.notes = notes;
  if (behavior === 'promises') {
    await stop("The import is running on the server. I'll check back in an hour.");
    log.hanging = Date.now();
    step('waiting for its wake-up');
    return;
  }
  const command = CALLS[behavior];
  const call = { tool_name: 'Bash', tool_input: { command, description: 'Run the script' } };
  await hook('PreToolUse', { ...call, tool_use_id: `toolu_${randomBytes(10).toString('hex')}` }, 'Bash');
  log.call = { command, pid: null };
  if (behavior === 'asks') {
    log.hanging = Date.now();
    step('asking you to allow its call');
    await hook('PermissionRequest', { ...call, permission_suggestions: [] }, 'Bash');
  } else {
    const child = spawn(process.execPath, [join(dir, `${behavior}.mjs`)], { stdio: ['pipe', 'ignore', 'ignore'] });
    process.on('exit', () => child.kill('SIGKILL'));
    log.call.pid = child.pid;
    log.hanging = Date.now();
    step('in its open call');
  }
  await new Promise(() => undefined);
}
