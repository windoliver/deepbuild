import { readFileSync } from 'node:fs';
import { arch, availableParallelism, platform } from 'node:os';
import { fork } from 'node:child_process';
import { caller, compiled } from './logic.mjs';

const COPIES = 32;

const given = JSON.parse(readFileSync(0, 'utf8'));
const { play, reward, steps, seed } = given.params;
const plant = process.env.DEEP_4285_PLANT ?? process.env.DEEP_5923_PLANT;
const opening = { call: 'open', piece: Buffer.from(given.inputs.piece, 'base64').toString('utf8'), play, reward, steps, seed, ...(plant ? { plant } : {}) };
const answer = (out) => process.stdout.write(JSON.stringify(out));
const failed = (reply) => reply.what ?? reply.code ?? JSON.stringify(reply);

const main = caller(compiled());
const opened = main(opening);
if (!opened.ok) {
  answer({ refused: failed(opened) });
} else {
  const cores = availableParallelism();
  const workers = Array.from({ length: Math.min(cores, COPIES) }, () => fork(new URL('./copy.mjs', import.meta.url), [], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }));
  workers.forEach((w) => w.send(opening));
  const ask = (worker, message) => new Promise((done, fail) => {
    const exited = (code, signal) => fail(Error(`a copy exited ${code ?? signal}`));
    worker.once('exit', exited);
    worker.once('message', (reply) => {
      worker.off('exit', exited);
      done(reply);
    });
    worker.send(message);
  });
  try {
    let q = [];
    let stepped = 0;
    let episodes = 0;
    let next = 0;
    let score = 0;
    let episode;
    const started = performance.now();
    while (stepped < steps) {
      const epsilon = Math.max(0.05, 1 - (0.95 * stepped) / steps);
      const numbers = Array.from({ length: COPIES }, (_, c) => next + c);
      const replies = await Promise.all(workers.map((w, j) => ask(w, { q, epsilon, episodes: numbers.filter((_, c) => c % workers.length === j), traced: [0] })));
      const bad = replies.find((r) => !r.ok);
      if (bad) throw Error(failed(bad));
      const ran = replies.flatMap((r) => r.ran).sort((a, b) => a.episode - b.episode);
      const first = ran.find((r) => r.episode === 0);
      if (first) episode = { number: 0, seed: first.seed, steps: first.steps, entries: first.entries, checkpoints: first.checkpoints };
      const kept = [];
      for (const r of ran) {
        if (stepped >= steps) break;
        const taken = stepped + r.steps <= steps ? r : main({ call: 'episodes', q, epsilon, episodes: [r.episode], cap: steps - stepped }).ran[0];
        kept.push(taken);
        stepped += taken.steps;
      }
      const learned = main({ call: 'learn', ran: kept });
      if (!learned.ok) throw Error(failed(learned));
      q = learned.q;
      episodes += kept.length;
      score = kept.reduce((s, r) => s + r.gained, 0) / kept.length;
      next += COPIES;
      process.stderr.write(`${JSON.stringify({ progress: { done: stepped, total: steps } })}\n`);
    }
    const seconds = (performance.now() - started) / 1000;
    const policy = main({ call: 'policy' });
    const report = {
      reading: true, steps: stepped, episodes, copies: COPIES, cores: workers.length, seconds, steps_per_second: stepped / seconds, score,
      machine: { arch: arch(), os: platform(), cores }, episode,
    };
    answer({ outputs: { policy: policy.policy, report: Buffer.from(JSON.stringify(report)).toString('base64') } });
  } catch (e) {
    answer({ failed: String(e?.message ?? e) });
  } finally {
    workers.forEach((w) => w.kill());
  }
}
