import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [kit, name, out] = process.argv.slice(2);
const { Run } = await import(join(kit, 'run.mjs'));
const run = new Run(name, { session: 'a test', issue: 1, steps: [] }, '0', '0');
run.out = out;
const left = spawn('sleep', ['300'], { stdio: 'ignore', detached: true });
const runs = () => existsSync(`/proc/${left.pid}`);
const before = runs(), swept = await run.sweep({ name: 'a-step' });
writeFileSync(join(out, 'swept.json'), JSON.stringify({ ownUnit: run.cgroup !== null, before, swept, after: runs() }));
process.exit(0);
