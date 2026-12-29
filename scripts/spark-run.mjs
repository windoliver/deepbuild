import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { CHECKOUT, LIMITS, RUN_NAME, isProof, listedWrongPrograms, proofBound, readPlan, unitSeconds } from './spark-run/plan.mjs';
import { Run, issueless, md5, now, ordersOf, redact, runnerNow } from './spark-run/run.mjs';

const [verb, given, queue] = process.argv.slice(2), folder = resolve(given ?? '.'), name = basename(folder), file = join(folder, 'plan');
let signed = 'spark-run.mjs';
const refuse = (...reasons) => {
  for (const reason of reasons) console.log(`REFUSED ${reason}`);
  if (verb === 'wait' && queue && RUN_NAME.test(name)) appendFileSync(queue, `${redact(`END ${name} ${now()} (${signed}) exit 1; refused: ${reasons.join('; ')}; nothing started, nothing ran`).replace(/[^\x20-\x7e]+/g, ' ')}\n`);
  process.exit(verb === 'wait' ? 1 : 2);
};

if (!['check', 'arm', 'wait'].includes(verb) || !given || (verb !== 'check' && !queue)) refuse('usage: spark-run.mjs check <run folder> | arm <run folder> <queue file> | wait <run folder> <queue file>');
if (!RUN_NAME.test(name)) refuse(`the run folder's name ${name} is not 3 to 20 lower-case letters and digits, a letter first`);
const usedBefore = ['out', 'repo', 'trees'].filter((made) => existsSync(join(folder, made)));
const leave = (why) => {
  console.log(`REFUSED ${why}; the queue gets no line, since ${name} is another wait's`);
  process.exit(1);
};
if (verb === 'wait' && usedBefore.length) leave(`the run folder holds ${usedBefore.join(' and ')} already`);
if (!existsSync(file)) refuse(`${given}/plan does not exist`);
const text = readFileSync(file, 'utf8'), planMd5 = md5(text), { plan, errors } = readPlan(text);
if (!plan) refuse(...errors);
signed = plan.session;
if (verb !== 'check' && process.platform !== 'linux') refuse(`${verb} runs on Linux only`);
const runner = runnerNow(), names = [['plan', planMd5.slice(0, 8)], ['runner', runner.slice(0, 10)]];
if (verb !== 'check' && !runner) refuse('git gives no commit for the checkout this runs from');
if (verb !== 'check' && runner.length > 10) refuse('the checkout\'s scripts are not those of its commit');
const orders = () => ordersOf(name, readFileSync(queue, 'utf8'));
const misnamed = (ask, needed) => names.some(([what, ours]) => {
  const named = ask?.match(new RegExp(`\\b${what} ([0-9a-f]{${ours.length}})\\b`))?.[1];
  return named === undefined ? needed : named !== ours;
});

if (verb === 'check') {
  const listed = listedWrongPrograms(plan);
  for (const step of plan.steps) console.log(`${step.name}: ${step.kind} at ${step.at ?? 'head'}, ${step.bound} s: ${step.run.join(' ')}`);
  console.error(`${names.map((named) => named.join(' ')).join(', ')}, RuntimeMaxSec ${unitSeconds(plan)}, start floor ${LIMITS.diskGuardGB + plan.diskGB}G${plan.steps.some(isProof) ? `, ${listed} wrong programs, a proof of at most ${proofBound(listed)} s` : ''}`);
}

if (verb === 'arm') {
  const { ask, spent } = orders();
  const lacking = issueless(folder, plan);
  if (lacking) refuse(lacking);
  if (usedBefore.length) refuse(`the run folder holds ${usedBefore.join(' and ')} of an earlier run; take a new name`);
  if (spent) refuse(`${name} had a GO before its newest ASK; take a new name`);
  if (misnamed(ask, true)) refuse(`the newest ASK ${name} line does not name ${names.map((named) => named.join(' ')).join(' and ')}`);
  const properties = ['Type=exec', 'MemoryMax=24G', 'MemoryHigh=22G', 'MemorySwapMax=2G', 'OOMPolicy=continue', 'OOMScoreAdjust=600', 'AllowedCPUs=0-15', 'TasksMax=4096', 'KillMode=control-group', 'TimeoutStopSec=90', 'AppArmorProfile=claude-desktop', `RuntimeMaxSec=${unitSeconds(plan)}`];
  const unit = spawnSync('systemd-run', ['--user', '--collect', `--unit=${name}`, ...properties.flatMap((property) => ['-p', property]), '/usr/bin/taskset', '-c', '0-15', process.execPath, join(CHECKOUT, 'scripts/spark-run.mjs'), 'wait', folder, resolve(queue)], { encoding: 'utf8' });
  if (unit.status !== 0) refuse(`systemd-run failed: ${unit.stderr.trim()}`);
  console.log(`ARMED ${name}: it waits for a GO after its newest ASK, at most ${LIMITS.gateSeconds / 3600} h`);
}

if (verb === 'wait') {
  const run = new Run({ folder, queue: resolve(queue), plan, planMd5, runner }), since = Date.now();
  let started = false;
  const close = (why, code) => {
    run.say('END', `exit ${code}; ${why}; nothing started, nothing ran, nothing written`);
    process.exit(code);
  };
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => (started ? run.halt(`${signal}, a stop from outside the run`, 143) : close(`stopped by ${signal} before its GO`, 143)));
  process.on('uncaughtException', (error) => {
    if (!started) close(`the wait for its GO failed: ${error.message}`, 1);
    run.finish('BLOCKED', `the runner itself failed: ${error.message}`);
    process.exit(1);
  });
  const named = !misnamed(orders().ask, true);
  console.log(`WAITING ${name}: for a GO after its newest ASK`);
  const look = setInterval(async () => {
    const { ask, go } = orders();
    if (ask && misnamed(ask, named)) close('the newest ASK names another plan or runner, or leaves one out', 1);
    if (!go) return Date.now() - since > LIMITS.gateSeconds * 1000 && close(`no GO in ${LIMITS.gateSeconds / 3600} h`, 1);
    clearInterval(look);
    if (runnerNow() !== runner) close('the checkout this runs from changed while it waited', 1);
    try {
      mkdirSync(run.out);
    } catch (error) {
      if (error.code === 'EEXIST') leave('another wait has started the run');
      close(`the run's out folder could not be made: ${error.message}`, 1);
    }
    started = true;
    run.unnamed = misnamed(ask, true);
    await run.work();
    process.exit(run.code);
  }, 2000);
}
