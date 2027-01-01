import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildsPackages } from './builds.mjs';
import { LIMITS, RUN_NAME, boundSays, counterOf, inRunOrder, isProof, overtaken, proofBound, readPlan, ruledOf, unitSeconds } from './plan.mjs';
import { KIT, Run, VERSION, earlierRecord, heldBefore, standsFrom, folderOf, listedAtHead, md5, now, ordersOf, say, unruled } from './run.mjs';

const FILES = ['kit.mjs', 'plan.mjs', 'run.mjs', 'inside.mjs', 'verdict.mjs', 'builds.mjs', 'throttle.mjs'];
const kitMd5 = () => md5(FILES.map((file) => `${md5(readFileSync(join(KIT, file)))}  ${file}\n`).join(''));
const NODE = 'v24.22.0';

const refuse = (...reasons) => {
  for (const reason of reasons) console.log(`REFUSED ${reason}`);
  process.exit(2);
};

const [verb, name, armedPlan, armedKit] = process.argv.slice(2);
if (!['check', 'arm', 'gate'].includes(verb) || !RUN_NAME.test(name ?? '')) refuse('usage: kit.mjs check <run> | kit.mjs arm <run>; a run is a short lower-case name, and its plan is ~/runs/<run>/plan');
if (process.version !== NODE) refuse(`node ${process.version} runs this; the kit was read with ${NODE}`);
const file = join(folderOf(name), 'plan');
if (!existsSync(file)) refuse(`~/runs/${name}/plan does not exist`);
const text = readFileSync(file, 'utf8'), planMd5 = md5(text);
const counted = (wanted) => {
  try {
    return listedAtHead(wanted, folderOf(name));
  } catch (error) {
    return refuse(error.message);
  }
};
const { plan, errors, listed } = readPlan(text, counted);
if (!plan) refuse(...errors);

const properties = () => [
  'MemoryMax=24G', 'MemoryHigh=22G', 'MemorySwapMax=2G', 'OOMPolicy=continue', 'OOMScoreAdjust=600', 'AllowedCPUs=0-15', 'TasksMax=4096',
  'KillMode=control-group', 'TimeoutStopSec=90', 'AppArmorProfile=claude-desktop', `RuntimeMaxSec=${unitSeconds(plan, listed)}`,
];
const active = () => spawnSync('systemctl', ['--user', 'is-active', '-q', name]).status === 0;
const usedBefore = () => ['out', 'repo', 'trees'].filter((folder) => existsSync(join(folderOf(name), folder)));

const settingsOf = ({ env }) => Object.entries(env).map(([name, path]) => `${name}=~/.local/share/${path}`).join(' ');
const mayReuse = (step) => buildsPackages(step) && !plan.landing && plan.reuse !== 'off';

if (verb === 'check') {
  const earlier = plan.earlierRecord ? earlierRecord(name, plan, undefined, true) : null;
  if (earlier?.refused) refuse(earlier.refused);
  const held = earlier ? heldBefore(plan, earlier, folderOf(name)) : null;
  if (held?.main) {
    console.log(`Main is held at ${held.main}, which ${held.from} ran on; the newest main is ${held.newest}.`);
    console.log(held.changed.length ? `Main changed ${held.changed.length} paths between the two: ${held.changed.join(' ')}` : 'Main changed nothing between the two.');
    for (const path of held.shared) console.log(`${path}: main changed it, and so does the pull request or a wrong program of its issue: the proof would give no basis on the newest main`);
    if (!held.shared.length) console.log('None of them is a file of the pull request or one that a wrong program of its issue plants in.');
  }
  if (held?.refused) refuse(held.refused);
  const stood = plan.steps.filter((step) => step.standsFrom).map((step) => ({ step, ...standsFrom(name, plan, step, null) }));
  console.log('The run takes the steps in this order, static steps first:');
  const passes = (step) => { const names = overtaken(plan.steps, step); return names.length ? `, before ${names.join(' ')}, which the plan puts ahead of it` : ''; };
  for (const step of inRunOrder(plan.steps)) console.log(`${step.name}: ${step.kind} at ${step.at ?? 'head'}, ${boundSays(step)}, read by ${counterOf(step)}${step.fails ? ', expected to fail' : ''}${step.env ? `, with ${settingsOf(step)}` : ''}${mayReuse(step) ? ', or taken from an earlier run' : ''}${step.writes ? `, writes ${step.writes.join(' ')}` : ''}${passes(step)}: ${step.run.join(' ')}`);
  for (const { step, run, tree, why } of stood) console.log(`${step.name}: ${tree ? `stands from ${run} and does not run, if this tree is ${tree} and the GO names both` : `runs, since it does not stand from ${step.standsFrom}: ${why}`}`);
  const proofs = plan.steps.filter(isProof), bounded = proofs.length ? `proof bound ${proofs.map(boundSays).join(' and ')} of at most ${proofBound(listed, ruledOf(plan))} s, ${ruledOf(plan) ? `which only "RULING ${name} <time> coord-test-runs ...: one proof of at most ${ruledOf(plan)} s" after this ASK gives; without it ${proofBound(listed)} s` : 'the most'} for the ${listed} wrong programs that #${plan.issue} lists at the head` : 'no proof';
  console.log(`\nRuntimeMaxSec ${unitSeconds(plan, listed)}; start floor ${LIMITS.diskGuardGB + plan.diskGB}G; ${proofs.length ? 'claims a bay pair' : 'claims no bays'}`);
  console.log(`ASK ${name} <time> (${plan.session}) to coord-test-runs: kit ${VERSION} ${kitMd5().slice(0, 8)}, plan ${planMd5.slice(0, 8)}; ${bounded};${earlier ? ` its proof is given the record of ${earlier.name}, sha256 ${earlier.sha256}, once your GO names both; main ${held.main.slice(0, 10)} is held from ${held.from}, the newest is ${held.newest.slice(0, 10)}, and none of the ${held.changed.length} paths changed between them is one of the pull request or its wrong programs;` : ''}${stood.filter(({ tree }) => tree).map(({ step, run, tree }) => ` step ${step.name} stands from ${run}, kept tree ${tree}, once your GO names both;`).join('')} <what it reads and why>`);
}

if (verb === 'arm') {
  if (usedBefore().length) refuse(`~/runs/${name} holds ${usedBefore().join(' and ')} of an earlier run; take a new name`);
  if (active()) refuse(`a unit named ${name} is already active`);
  const { ask, order, spent } = ordersOf(name);
  if (spent) refuse(`${name} had a GO before its newest ASK; take a new name`);
  if (!ask?.includes(planMd5.slice(0, 8)) || !ask.includes(kitMd5().slice(0, 8))) refuse(`the newest ASK ${name} line does not name plan ${planMd5.slice(0, 8)} and kit ${kitMd5().slice(0, 8)}`);
  if (order && /^(WITHDRAW|STOP)/.test(order)) refuse(`the newest order for ${name} is ${order.slice(0, 60)}`);
  const unit = spawnSync('systemd-run', ['--user', '--collect', `--unit=${name}`, ...properties().flatMap((property) => ['-p', property]), '/usr/bin/taskset', '-c', '0-15', process.execPath, join(KIT, 'kit.mjs'), 'gate', name, planMd5, kitMd5()], { encoding: 'utf8' });
  if (unit.status !== 0) refuse(`systemd-run failed: ${unit.stderr.trim()}`);
  console.log(`ARMED ${name}: it waits for a GO after its newest ASK, at most ${LIMITS.gateSeconds / 3600} h`);
}

if (verb === 'gate') {
  const run = new Run(name, plan, planMd5, kitMd5());
  const closed = (why, code) => {
    say(`END ${name} ${now()} (${plan.session}): ${why}; nothing started, nothing ran, nothing written`);
    process.exit(code);
  };
  let started = false;
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => (started ? run.halt(`${signal}, a stop from outside the run`) : closed(`stopped at its gate by ${signal}`, 143)));
  process.on('uncaughtException', (error) => {
    if (!started) closed(`the gate failed: ${error.message}`, 3);
    run.finish('BLOCKED', `the kit itself failed: ${error.message}`);
    process.exit(run.code ?? 1);
  });
  if (planMd5 !== armedPlan || kitMd5() !== armedKit) closed('the plan or the kit changed between arming and the gate', 3);
  const armedAt = Date.now();
  say(`NOTE ${name} ${now()} (${plan.session}): armed, the unit waits at its gate for a GO, plan ${planMd5.slice(0, 8)}, kit ${VERSION} ${armedKit.slice(0, 8)}, RuntimeMaxSec ${unitSeconds(plan, listed)}`);
  const look = setInterval(async () => {
    const { ask, go } = ordersOf(name);
    if (!ask?.includes(planMd5.slice(0, 8))) closed('the newest ASK names another plan', 3);
    if (!go) return Date.now() - armedAt > LIMITS.gateSeconds * 1000 && closed(`no GO in ${LIMITS.gateSeconds / 3600} h`, 3);
    clearInterval(look);
    if (unruled(name, plan)) closed(unruled(name, plan), 3);
    if (plan.earlierRecord) {
      const record = earlierRecord(name, plan), held = record.refused ? record : heldBefore(plan, record, folderOf(name));
      if (held.refused) closed(held.refused, 3);
      run.held = held;
    }
    if (md5(readFileSync(file)) !== planMd5 || kitMd5() !== armedKit) closed('the plan or the kit changed after the ASK', 3);
    started = true;
    await run.work();
    process.exit(run.code ?? 1);
  }, 20_000);
}
