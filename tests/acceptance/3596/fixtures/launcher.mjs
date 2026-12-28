import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , state, file] = process.argv;
if (!state || !file) {
  process.stderr.write('usage: launcher.mjs <state folder> <service definition>\n');
  process.exit(2);
}
mkdirSync(state, { recursive: true });
const text = readFileSync(file, 'utf8');
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const quotedWords = (line) => [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
const pairOf = (word) => [word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)];
const plist = file.endsWith('.plist');
const program = plist
  ? [...(/<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(text)?.[1] ?? '').matchAll(/<string>([\s\S]*?)<\/string>/g)].map((m) => unxml(m[1]))
  : quotedWords(/^ExecStart=(.*)$/m.exec(text)?.[1] ?? '');
const env = plist
  ? Object.fromEntries([...(/<key>EnvironmentVariables<\/key>\s*<dict>([\s\S]*?)<\/dict>/.exec(text)?.[1] ?? '').matchAll(/<key>([\s\S]*?)<\/key>\s*<string>([\s\S]*?)<\/string>/g)].map((m) => [unxml(m[1]), unxml(m[2])]))
  : Object.fromEntries(quotedWords(/^Environment=(.*)$/m.exec(text)?.[1] ?? '').filter((word) => word.includes('=')).map(pairOf));
const pidsFile = join(state, 'started.pids');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
const startedPids = () => { try { return readFileSync(pidsFile, 'utf8').split('\n').map(Number).filter((n) => n > 0); } catch { return []; } };
if (startedPids().some(alive)) process.exit(0);
if (!program.length) {
  process.stderr.write(`${file} names no program\n`);
  process.exit(1);
}
const log = openSync(join(state, 'job.log'), 'a');
const child = spawn(program[0], program.slice(1), { env: { ...process.env, ...env }, detached: true, stdio: ['ignore', log, log] });
child.on('error', (error) => {
  process.stderr.write(`${program[0]} didn't start: ${error.message}\n`);
  process.exit(1);
});
child.on('spawn', () => {
  appendFileSync(pidsFile, `${child.pid}\n`);
  child.unref();
  process.exit(0);
});
