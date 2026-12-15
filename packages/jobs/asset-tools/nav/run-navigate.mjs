import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { navigate } from './navigate.mjs';
import { Refused } from './world.mjs';

const ONE_CORE = '--single-threaded-gc';
if (!process.execArgv.includes(ONE_CORE)) process.exit(spawnSync(process.execPath, [ONE_CORE, fileURLToPath(import.meta.url)], { stdio: 'inherit' }).status ?? 1);

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const given = Object.fromEntries(Object.entries(inputs).map(([n, v]) => [n, Buffer.from(Array.isArray(v) ? v[0] : v, 'base64')]));
let answer;
try {
  answer = { outputs: Object.fromEntries(Object.entries(navigate(params, given, process.env.DEEP_183_PLANT || process.env.DEEP_271_PLANT || process.env.DEEP_272_PLANT || process.env.DEEP_3980_PLANT || undefined)).map(([n, b]) => [n, Buffer.from(b).toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `navigate: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
