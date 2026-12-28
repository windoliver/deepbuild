import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , stateDir, definitionFile] = process.argv;
if (!stateDir || !definitionFile) {
  process.stderr.write('usage: service-manager.mjs <state folder> <service definition>\n');
  process.exit(2);
}
mkdirSync(stateDir, { recursive: true });
const text = readFileSync(definitionFile, 'utf8');
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const quotedWords = (line) => [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
const isPlist = definitionFile.endsWith('.plist');
const programWords = isPlist
  ? [...(/<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(text)?.[1] ?? '').matchAll(/<string>([\s\S]*?)<\/string>/g)].map((m) => unxml(m[1]))
  : quotedWords(/^ExecStart=(.*)$/m.exec(text)?.[1] ?? '');
const serviceEnv = isPlist
  ? Object.fromEntries([...(/<key>EnvironmentVariables<\/key>\s*<dict>([\s\S]*?)<\/dict>/.exec(text)?.[1] ?? '').matchAll(/<key>([\s\S]*?)<\/key>\s*<string>([\s\S]*?)<\/string>/g)].map((m) => [unxml(m[1]), unxml(m[2])]))
  : Object.fromEntries(quotedWords(/^Environment=(.*)$/m.exec(text)?.[1] ?? '').filter((w) => w.includes('=')).map((w) => [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)]));
const pidsFile = join(stateDir, 'started.pids');
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
const startedPids = () => { try { return readFileSync(pidsFile, 'utf8').split('\n').map(Number).filter((n) => n > 0); } catch { return []; } };
appendFileSync(join(stateDir, 'calls.log'), `${definitionFile}\n`);
if (startedPids().some(isAlive)) process.exit(0);
if (!programWords.length) {
  process.stderr.write(`${definitionFile} names no program\n`);
  process.exit(1);
}
const log = openSync(join(stateDir, 'service.log'), 'a');
const child = spawn(programWords[0], programWords.slice(1), { env: { ...process.env, ...serviceEnv }, detached: true, stdio: ['ignore', log, log] });
child.on('error', (error) => {
  process.stderr.write(`${programWords[0]} didn't start: ${error.message}\n`);
  process.exit(1);
});
child.on('spawn', () => {
  appendFileSync(pidsFile, `${child.pid}\n`);
  child.unref();
  process.exit(0);
});
