import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

const settingsFile = join(process.env.HOME ?? '', '.claude', 'settings.json');

const commandsFor = (event) => {
  const settings = JSON.parse(readFileSync(settingsFile, 'utf8'));
  const groups = settings?.hooks?.[event];
  if (!Array.isArray(groups)) return [];
  return groups.flatMap((group) => (Array.isArray(group?.hooks) ? group.hooks : [])).filter((h) => h?.type === 'command' && typeof h.command === 'string').map((h) => h.command);
};

const runOne = (command, payload, env, cwd) => new Promise((resolve) => {
  const child = spawn('/bin/sh', ['-c', command], { cwd, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'], timeout: 30_000 });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
  child.on('error', (error) => resolve({ command, code: null, signal: null, stdout, stderr: `${stderr}${error.message}` }));
  child.on('close', (code, signal) => resolve({ command, code, signal, stdout, stderr }));
  child.stdin.on('error', () => undefined);
  child.stdin.end(JSON.stringify(payload));
});

const reply = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);

const lines = createInterface({ input: process.stdin });
let queue = Promise.resolve();
lines.on('line', (raw) => {
  queue = queue.then(async () => {
    let order;
    try {
      order = JSON.parse(raw);
    } catch {
      return;
    }
    const { n, op } = order;
    try {
      if (op === 'hook') {
        const commands = commandsFor(order.event);
        const ran = [];
        for (const command of commands) ran.push(await runOne(command, order.payload, order.env ?? {}, order.cwd ?? process.cwd()));
        reply({ n, pid: process.pid, commands: commands.length, ran });
      } else if (op === 'append') {
        mkdirSync(dirname(order.file), { recursive: true });
        appendFileSync(order.file, order.lines.map((l) => `${l}\n`).join(''));
        reply({ n });
      } else if (op === 'exit') {
        reply({ n });
        process.exit(0);
      } else {
        reply({ n, failed: `no op ${String(op)}` });
      }
    } catch (error) {
      reply({ n, failed: error instanceof Error ? error.message : String(error) });
    }
  });
});
lines.on('close', () => process.exit(0));
