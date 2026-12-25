import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

interface Scenario { calls: { call: string; t?: number }[] }
interface Answer { replies: { fixtures?: { name: string }[] }[] }

const [program, lost, command] = process.argv.slice(2);
const scenario = JSON.parse(readFileSync(0, 'utf8')) as Scenario;
const calls = scenario.calls.map((call) => (call.call === 'eval' ? { ...call, t: 0 } : call));
const real = spawnSync(program!, [command!], { input: `${JSON.stringify({ ...scenario, calls })}\n`, encoding: 'utf8', maxBuffer: 2 ** 30 });
const answer = JSON.parse(real.stdout) as Answer;
for (const reply of answer.replies) if (reply.fixtures) reply.fixtures = reply.fixtures.filter(({ name }) => name !== lost);
process.stdout.write(`${JSON.stringify(answer)}\n`);
