import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';

const PROGRAM = 'deep-show', MAIN = 'crates/deep-show/src/main.rs', ROUNDS = 3, PROOF_JOBS = '2';
const { CARGO_INCREMENTAL, CARGO_PROFILE_DEV_DEBUG, ...rest } = process.env;
const run = (command, args, cwd, env) => {
  const { status, stdout, stderr, error } = spawnSync(command, args, { cwd, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (status !== 0) throw Error(`${command} ${args.join(' ')}: ${error?.message ?? stderr.slice(-2000)}`);
  return stdout;
};
const modes = Object.entries({ full: {}, 'line-tables-only': { CARGO_PROFILE_DEV_DEBUG: 'line-tables-only' } }).map(([name, own]) => {
  const bay = join(tmpdir(), `link-${name}`), links = join(tmpdir(), `links-${name}.txt`), linker = join(tmpdir(), `linker-${name}`);
  writeFileSync(links, '');
  writeFileSync(linker, `#!/bin/sh\nexec /usr/bin/time -a -o '${links}' -f '%e %M' cc "$@"\n`, { mode: 0o755 });
  const env = { ...rest, ...own, RUSTC_WRAPPER: '', CARGO_TARGET_AARCH64_UNKNOWN_LINUX_GNU_LINKER: linker };
  run('git', ['clone', '-q', '--shared', process.cwd(), bay], process.cwd(), env);
  return { name, bay, links, linker, env, warm: [] };
});
const build = ({ bay, links, env }, own = {}) => {
  writeFileSync(links, '');
  const began = Date.now();
  run('cargo', ['build', '--frozen', '--bin', PROGRAM], bay, { ...env, ...own });
  const seconds = (Date.now() - began) / 1000;
  return { seconds, linked: readFileSync(links, 'utf8').trim().split('\n').map((line) => line.split(' ').map(Number)) };
};
const gib = (kib) => (kib / 2 ** 20).toFixed(1);
for (const mode of modes) {
  const { seconds, linked } = build(mode);
  console.log(`${mode.name}, cold: ${seconds.toFixed(0)} s, ${linked.length} links, the largest ${gib(Math.max(...linked.map(([, kib]) => kib)))} GiB, load ${loadavg()[0].toFixed(0)}`);
}
for (let round = 1; round <= ROUNDS; round++) {
  for (const mode of round % 2 ? modes : modes.toReversed()) {
    appendFileSync(join(mode.bay, MAIN), `\n#[used]\nstatic KIT_PROBE_${round}: u32 = ${round};\n`);
    const { seconds, linked } = build(mode, { CARGO_BUILD_JOBS: PROOF_JOBS });
    if (linked.length !== 1 || !linked[0].every((value) => value > 0)) throw Error(`${mode.name}, warm ${round}: expected one link, read ${JSON.stringify(linked)}`);
    const [[link, kib]] = linked;
    mode.warm.push({ seconds, link, kib });
    console.log(`${mode.name}, warm ${round}: ${seconds.toFixed(1)} s, its link ${link.toFixed(1)} s and ${gib(kib)} GiB, load ${loadavg()[0].toFixed(0)}`);
  }
}
const median = (all) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)];
for (const { name, bay, links, linker, env, warm } of modes) {
  const [seconds, link, kib] = ['seconds', 'link', 'kib'].map((key) => median(warm.map((one) => one[key])));
  console.log(`${name}, median of ${ROUNDS} warm builds: ${seconds.toFixed(1)} s, link ${link.toFixed(1)} s and ${gib(kib)} GiB; target ${run('du', ['-sm', 'target'], bay, env).split('\t')[0]} MB, ${PROGRAM} ${Math.round(statSync(join(bay, 'target/debug', PROGRAM)).size / 2 ** 20)} MB`);
  for (const own of [bay, links, linker]) rmSync(own, { recursive: true });
}
