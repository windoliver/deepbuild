import { readFileSync } from 'node:fs';
import { physics } from '../../../packages/jobs/game/check/wasm.mjs';

const call = JSON.parse(readFileSync(0, 'utf8'));
physics({ call: 'backend' });
const before = process.cpuUsage();
let answer;
try { answer = { reply: physics(call) }; } catch (error) { answer = { trap: String(error) }; }
const { user, system } = process.cpuUsage(before);
process.stdout.write(JSON.stringify({ ...answer, cpuSeconds: (user + system) / 1e6 }));
