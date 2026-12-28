import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readPlan } from '../v6b/plan.mjs';

const [, , run, issue, branch, session] = process.argv;
const refuse = (why) => {
  console.error(`REFUSED ${why}`);
  process.exit(2);
};
if (!session || !/^[a-z][a-z0-9]{2,19}$/.test(run) || !/^\d+$/.test(issue)) refuse('usage: warm.mjs <new run name> <issue> <branch on GitHub> "<session>"');
const remote = spawnSync('git', ['ls-remote', 'origin', `refs/heads/${branch}`, 'refs/heads/main'], { cwd: join(homedir(), 'deepbuild'), encoding: 'utf8', timeout: 30_000 });
const refs = Object.fromEntries(remote.stdout.split('\n').filter(Boolean).map((line) => line.split('\t').reverse())), head = refs[`refs/heads/${branch}`], main = refs['refs/heads/main'];
if (!head || !main) refuse(`GitHub shows no ${head ? 'main' : `branch ${branch}`}`);

const warm = (role) => ({ name: `warm-${role}`, kind: 'build', at: 'trial', bound: 5400, run: ['node', 'scripts/bays.mjs', role, '--', 'env', '-u', 'CARGO_INCREMENTAL', '-u', 'CARGO_PROFILE_DEV_DEBUG', 'cargo', 'build', '--locked', '--workspace', '--keep-going', '-j', '4'] });
const plan = { pr: null, issue: Number(issue), branch, head, main, session, landing: false, diskGB: 60, steps: [{ name: 'npm-ci', kind: 'build', at: 'trial', bound: 900, run: ['npm', 'ci', '--no-audit', '--no-fund'] }, { name: 'crates', kind: 'build', at: 'trial', bound: 900, run: ['cargo', 'fetch', '--locked'] }, { name: 'crates-main', kind: 'build', at: 'main', bound: 900, run: ['cargo', 'fetch', '--locked'] }, warm('base'), warm('change')] };
const folder = join(homedir(), 'runs', run), text = `${JSON.stringify(plan, null, 2)}\n`, { errors } = readPlan(text);
if (errors?.length) refuse(errors.join('; '));
try {
  mkdirSync(folder);
} catch (error) {
  refuse(`${run} cannot be made (${error.code}); take a new name`);
}
writeFileSync(join(folder, 'plan'), text);
const kit = join(import.meta.dirname, '../v6b/kit.mjs'), checked = spawnSync(process.execPath, [kit, 'check', run], { encoding: 'utf8' }), ask = `${checked.stdout}${checked.stderr}`.split('\n').find((line) => line.startsWith(`ASK ${run} <time>`));
if (!ask) refuse(`the kit takes no plan ${run}: ${checked.stdout}${checked.stderr}`);
console.log(`${ask.replace('<time>', new Date().toISOString().replace(/\.\d+Z$/, 'Z')).replace(/; <.*>$/, '')}. A bay warm-up, no landing and no evidence: it builds the workspace in the base bay and then the change bay of the lowest free pair, for ${branch} at ${head.slice(0, 10)} merged with main ${main.slice(0, 10)}, 90 min each at most, and seals each. It holds one build grant and one pair, though the kit says it claims no bays. No proof may get its GO while it is live.`);
console.error(`plan written; with the line above in the queue, arm it: ~/.local/bin/node ~/runs/kit/v6b/kit.mjs arm ${run}`);
