import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { LIMITS, RUN_NAME, readPlan, unitSeconds } from './spark-run/plan.mjs';
import { CHECKOUT, Run, gitIn, md5, ordersOf } from './spark-run/run.mjs';

const refuse = (...reasons) => {
  for (const reason of reasons) console.log(`REFUSED ${reason}`);
  process.exit(2);
};

const [verb, given, queue] = process.argv.slice(2);
if (!['check', 'arm', 'wait'].includes(verb) || !given || (verb !== 'check' && !queue)) refuse('usage: spark-run.mjs check <run folder> | arm <run folder> <queue file> | wait <run folder> <queue file>');
const folder = resolve(given), name = basename(folder), file = join(folder, 'plan');
if (!RUN_NAME.test(name)) refuse(`the run folder's name ${name} is not 3 to 20 lower-case letters and digits, a letter first`);
if (!existsSync(file)) refuse(`${given}/plan does not exist`);
const text = readFileSync(file, 'utf8'), planMd5 = md5(text), { plan, errors } = readPlan(text);
if (!plan) refuse(...errors);
if (verb !== 'check' && process.platform !== 'linux') refuse(`${verb} runs on Linux only`);
const usedBefore = ['out', 'repo', 'trees'].filter((made) => existsSync(join(folder, made)));
const runnerNow = () => gitIn(CHECKOUT, ['rev-parse', '--short=10', 'HEAD']).text + gitIn(CHECKOUT, ['status', '--porcelain', '--', 'scripts']).text;
const orders = () => ordersOf(name, readFileSync(queue, 'utf8'));
const otherPlan = (ask) => ask?.match(/\bplan ([0-9a-f]{8})\b/)?.[1] !== planMd5.slice(0, 8);

if (verb === 'check') {
  for (const step of plan.steps) console.log(`${step.name}: ${step.kind} at ${step.at ?? 'head'}, ${step.bound} s: ${step.run.join(' ')}`);
  console.error(`plan ${planMd5.slice(0, 8)}, runner ${gitIn(CHECKOUT, ['rev-parse', '--short=10', 'HEAD']).text}, RuntimeMaxSec ${unitSeconds(plan)}, start floor ${LIMITS.diskGuardGB + plan.diskGB}G`);
}

if (verb === 'arm') {
  const { ask, spent } = orders(), runner = gitIn(CHECKOUT, ['rev-parse', '--short=10', 'HEAD']).text;
  if (usedBefore.length) refuse(`the run folder holds ${usedBefore.join(' and ')} of an earlier run; take a new name`);
  if (spent) refuse(`${name} had a GO before its newest ASK; take a new name`);
  if (gitIn(CHECKOUT, ['status', '--porcelain', '--', 'scripts']).text) refuse('the checkout\'s scripts are not those of its commit');
  if (otherPlan(ask) || !ask.includes(runner)) refuse(`the newest ASK ${name} line does not name plan ${planMd5.slice(0, 8)} and runner ${runner}`);
  const properties = ['MemoryMax=24G', 'MemoryHigh=22G', 'MemorySwapMax=2G', 'OOMPolicy=continue', 'OOMScoreAdjust=600', 'AllowedCPUs=0-15', 'TasksMax=4096', 'KillMode=control-group', 'TimeoutStopSec=90', 'AppArmorProfile=claude-desktop', `RuntimeMaxSec=${unitSeconds(plan)}`];
  const unit = spawnSync('systemd-run', ['--user', '--collect', `--unit=${name}`, ...properties.flatMap((property) => ['-p', property]), '/usr/bin/taskset', '-c', '0-15', process.execPath, join(CHECKOUT, 'scripts/spark-run.mjs'), 'wait', folder, resolve(queue)], { encoding: 'utf8' });
  if (unit.status !== 0) refuse(`systemd-run failed: ${unit.stderr.trim()}`);
  console.log(`ARMED ${name}: it waits for a GO after its newest ASK, at most ${LIMITS.gateSeconds / 3600} h`);
}

if (verb === 'wait') {
  const run = new Run({ folder, queue: resolve(queue), plan, planMd5 }), since = Date.now(), runner = runnerNow();
  let started = false;
  const close = (why, code) => {
    run.say('END', `exit ${code}; ${why}; nothing started, nothing ran, nothing written`);
    process.exit(code);
  };
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => (started ? run.halt(`${signal}, a stop from outside the run`) : close(`stopped by ${signal} before its GO`, 143)));
  process.on('uncaughtException', (error) => {
    if (!started) close(`the wait for its GO failed: ${error.message}`, 1);
    run.finish('BLOCKED', `the runner itself failed: ${error.message}`);
    process.exit(1);
  });
  if (usedBefore.length) close(`the run folder holds ${usedBefore.join(' and ')} of an earlier run`, 1);
  console.log(`WAITING ${name}: for a GO after its newest ASK`);
  const look = setInterval(async () => {
    const { ask, go } = orders();
    if (/\bplan [0-9a-f]{8}\b/.test(ask ?? '') && otherPlan(ask)) close('the newest ASK names another plan', 1);
    if (!go) return Date.now() - since > LIMITS.gateSeconds * 1000 && close(`no GO in ${LIMITS.gateSeconds / 3600} h`, 1);
    clearInterval(look);
    if (runnerNow() !== runner) close('the checkout this runs from changed while it waited', 1);
    started = true;
    await run.work();
    process.exit(run.code);
  }, 2000);
}
