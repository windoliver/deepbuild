import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { numberAt } from './path.mjs';
import { BATCH, judged, search } from './search.mjs';

const given = JSON.parse(readFileSync(0, 'utf8'));
const { params, bakes, seed } = given.params;
const targets = given.params.targets.map((t) => ({ weight: 1, ...t }));
const plant = process.env.DEEP_4241_PLANT;
const atOnce = Number(process.env.DEEP_4241_TRIALS ?? Math.min(availableParallelism(), BATCH));
const world = JSON.parse(Buffer.from(given.inputs.world, 'base64').toString('utf8'));
const shaOf = (file) => createHash('sha256').update(Buffer.from(file, 'base64')).digest('hex');
const assets = Object.fromEntries((given.inputs.files ?? []).map((file) => [shaOf(file), file]));
const paths = params.map((p) => p.path);
const start = paths.map((path) => numberAt(world, path));

class Refused extends Error {}

const why = ({ issues, path, what, code }) => (issues ?? [{ path, what: what ?? code }]).map((i) => (i.path ? `${i.path}: ${i.what}` : i.what)).join('; ');

function refuseParams() {
  params.forEach(({ path, min, max }, i) => {
    if (start[i] === null) throw new Refused(`${path} names no number of the world`);
    if (paths.indexOf(path) !== i) throw new Refused(`${path} is in params twice`);
    if (!(min < max)) throw new Refused(`${path} has a min of ${min}, not under its max of ${max}`);
    if (start[i] < min || start[i] > max) throw new Refused(`${path} starts at ${start[i]}, outside ${min} to ${max}`);
  });
}

const ask = (worker, at) => new Promise((done, fail) => {
  const exited = (code, signal) => fail(Error(`a trial's process exited ${code ?? signal}`));
  worker.once('exit', exited);
  worker.once('message', (reply) => {
    worker.off('exit', exited);
    done(reply);
  });
  worker.send({ at });
});

async function trials(workers, points) {
  const readings = [];
  for (let from = 0; from < points.length; from += workers.length) {
    const together = points.slice(from, from + workers.length);
    const replies = await Promise.all(together.map((at, k) => ask(workers[k], at)));
    replies.forEach((reply, k) => {
      if (!reply.ok) throw new Refused(`a trial with ${paths.map((p, i) => `${p} = ${together[k][i]}`).join(' and ')} is refused: ${why(reply)}`);
    });
    readings.push(...(plant === 'finish-order' ? replies.reverse() : replies).map((r) => r.readings));
  }
  return readings;
}

async function fitted(workers) {
  if (plant === 'start-as-met') {
    const [readings] = await trials(workers, [start]);
    return { best: judged(targets, start, readings), bakes: 1, quiet: [], pinned: [], stop: 'met' };
  }
  const fit = search({ params, targets, bakes, seed }, start);
  let asked = fit.next();
  let done = 0;
  while (!asked.done) {
    const readings = await trials(workers, asked.value);
    done += readings.length;
    process.stderr.write(`${JSON.stringify({ progress: { done, total: bakes } })}\n`);
    asked = fit.next(readings);
  }
  return asked.value;
}

function answered({ best, bakes: ran, quiet, pinned, stop }) {
  const patch = paths.flatMap((path, i) => (quiet.includes(i) ? [] : [{ op: 'set', path, value: best.at[i] }]));
  if (plant === 'moves-another-body') patch.push({ op: 'set', path: 'bodies/idle/pose/pos/0', value: 1 });
  return {
    patch,
    loss: best.loss,
    readings: targets.map((t, k) => ({ probe: t.probe, value: best.readings[k] })),
    bakes: ran,
    stop,
    not_recoverable: quiet.map((i) => paths[i]),
    at_bound: stop === 'bounds' ? pinned.map((i) => ({ path: paths[i], bound: best.at[i] === params[i].max ? 'max' : 'min', value: best.at[i] })) : [],
  };
}

const answer = (out) => process.stdout.write(JSON.stringify(out));
let workers = [];
try {
  refuseParams();
  workers = Array.from({ length: atOnce }, () => fork(new URL('./trial.mjs', import.meta.url), [], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }));
  workers.forEach((w) => w.send({ world, assets, paths, probes: targets.map((t) => t.probe) }));
  answer({ outputs: { fit: Buffer.from(JSON.stringify(answered(await fitted(workers)))).toString('base64') } });
} catch (e) {
  answer({ [e instanceof Refused ? 'refused' : 'failed']: e.message });
} finally {
  workers.forEach((w) => w.kill());
}
