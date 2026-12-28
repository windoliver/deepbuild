import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const DIR = 'docs/spikes/4242';
const main = process.argv[2];
if (!/^[0-9a-f]{40}$/.test(main ?? '')) throw new Error('usage: node spikes/4242/record.mjs <the 40-hex main commit the readings ran on>');

const probe = JSON.parse(readFileSync(join(ROOT, DIR, 'raw/probe.json'), 'utf8'));
const sysctl = (key) => execFileSync('sysctl', ['-n', key], { encoding: 'utf8' }).trim();
const G = 9.81;
const WAYS = ['rope', 'force', 'coupling'];
const ANSWERS = { 2: 3.27, 5: 6.54, 20: 8.876 };

const fit = (points) => {
  const s = [0, 0, 0, 0, 0];
  const r = [0, 0, 0];
  for (const [t, y] of points) for (let k = 0, p = 1; k < 5; k += 1, p *= t) { s[k] += p; if (k < 3) r[k] += p * y; }
  const m = [[s[0], s[1], s[2]], [s[1], s[2], s[3]], [s[2], s[3], s[4]]];
  const det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  return 2 * det(m.map((row, i) => [row[0], row[1], r[i]])) / det(m);
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const energy = (run, s) => [[run.m1, s.heavy], [run.m2, s.light]].reduce((e, [m, w]) => e + m * (0.5 * (w.v[0] ** 2 + w.v[1] ** 2 + w.v[2] ** 2) + G * w.p[1]), 0);

const pulley = probe.pulley.map((run) => ({
  way: run.way, m1: run.m1, m2: run.m2, world: run.world, ground: run.ground,
  samples: run.samples.map(({ t, heavy, light }) => ({ t, heavy, light })),
  before_peg: run.summary.before_peg,
}));

const readings = (run) => {
  const a = -fit(run.samples.map((s) => [s.t, s.heavy.p[1]]));
  const answer = ((run.m1 - run.m2) * G) / (run.m1 + run.m2);
  const length = (s) => dist(s.heavy.p, run.ground.heavy) + dist(s.light.p, run.ground.light);
  const l0 = length(run.samples[0]);
  const [first, last] = [run.samples[0], run.samples.at(-1)];
  return {
    a, answer, error: (100 * (a - answer)) / answer,
    stretch: 1000 * Math.max(...run.samples.map((s) => Math.abs(length(s) - l0))),
    drift: (100 * (energy(run, last) - energy(run, first))) / (run.m1 * G * (first.heavy.p[1] - last.heavy.p[1])),
  };
};

const seeks = probe.seek.filter((row) => !row.gear && row.m1 === 2).map(({ way, step, play, seek, world }) => ({ way, step, play, seek, world }));
const seekNotes = probe.seek.filter((row) => row.gear || row.m1 !== 2).map(({ way, m1, gear, step, play, seek }) => ({ way, ...(gear ? { gear } : { m1 }), step, play, seek }));
const timed = (row) => ({ way: row.way, world: row.world, steps: row.steps, seconds: row.seconds, median_us: row.median_us, p95_us: row.p95_us, load: row.load });
const stepTimes = probe.time.filter((row) => WAYS.includes(row.way)).map(timed);
const baselines = probe.time.filter((row) => !WAYS.includes(row.way)).map(timed);
const gearRow = (row) => ('cannot' in row ? { way: row.way, cannot: row.cannot } : {
  way: row.way, world: row.world, ratio: row.ratio, torque: row.torque, inertia_a: row.inertia_a, inertia_b: row.inertia_b,
  coupling_drift_rad: row.coupling_drift_rad, samples: row.samples,
});
const gear = probe.gear.filter((row) => !row.note).map(gearRow);
const gearNotes = probe.gear.filter((row) => row.note).map((row) => ({ ...gearRow(row), note: row.note }));

const caps = 'It runs a gear, rack or pulley joint in dynamic mode only as a coupling of two coordinates of one articulation, held exactly and never slack, and runs path joints only in kinematic mode.';
const record = {
  main,
  machine: { model: sysctl('hw.model'), chip: sysctl('machdep.cpu.brand_string'), cores: Number(sysctl('hw.ncpu')) },
  probe: {
    source: ['spikes/4242/Cargo.toml', 'spikes/4242/src/main.rs', 'spikes/4242/src/fixture.rs', 'spikes/4242/src/worlds.rs', 'spikes/4242/src/rope.rs', 'spikes/4242/src/engine.rs', 'spikes/4242/record.mjs'],
    lock: 'spikes/4242/Cargo.lock',
    rope: probe.rope,
    hold_hz: probe.hold_hz,
    sweep: `${DIR}/raw/rope-sweep.json`,
  },
  g: G,
  pulley,
  seeks,
  seek_notes: seekNotes,
  step_times: stepTimes,
  step_time_baselines: baselines,
  gear,
  gear_notes: gearNotes,
  recommendation: {
    way: 'coupling',
    fields: ['of', 'ratio', 'articulated', 'pulley'],
    caps,
    fixtures: ['coupled/pulley_2_1', 'coupled/pulley_5_1', 'coupled/pulley_20_1', 'coupled/gear_pair_2_1', 'coupled/rack_pinion'],
    draft: `${DIR}/draft.md`,
  },
  design_line: {
    line: 'Gear, rack, pulley and path run only in kinematic mode, because Rapier lacks them (it couples gears only inside one articulated chain, and no gear is articulated yet), so `caps()` refuses them in dynamic mode, naming the joint.',
    call: 'put to the owner',
    proposed: 'Gear, rack and pulley run in dynamic mode as a coupling of two coordinates of one articulation, which Rapier holds exactly and never slack: a gear\'s `of` names two articulated hinges, a rack\'s an articulated hinge and slider, and a pulley\'s two articulated sliders, all in one articulation; any other gear, rack or pulley, and every path, runs only in kinematic mode, so `caps()` refuses it in dynamic mode, naming the joint.',
  },
};
writeFileSync(join(ROOT, DIR, 'record.json'), `${JSON.stringify(record, null, 1)}\n`);

const f = (n, d) => n.toFixed(d);
const lines = ['| way | ratio | a (m/s²) | answer (m/s²) | error | greatest stretch (mm) | energy drift (% of the fall) | before the peg: steps, a, error |', '|---|---|---|---|---|---|---|---|'];
for (const way of WAYS) for (const m1 of [2, 5, 20]) {
  const run = pulley.find((r) => r.way === way && r.m1 === m1);
  const x = readings(run);
  const b = run.before_peg;
  const window = b.steps === 60 ? 'all 60' : `${b.steps}, ${f(b.acceleration_m_s2, 4)}, ${f(b.error_percent, 3)}%`;
  lines.push(`| ${way} | ${m1}:1 | ${f(x.a, 4)} | ${f(ANSWERS[m1], 3)} | ${f(x.error, 3)}% | ${f(x.stretch, 2)} | ${f(x.drift, 3)}% | ${window} |`);
}
lines.push('', '| way | seek to step 30 against play | step hash at 30 | µs a step | median µs | p95 µs | load at start | load at end |', '|---|---|---|---|---|---|---|---|');
for (const way of WAYS) {
  const s = seeks.find((r) => r.way === way);
  const t = stepTimes.find((r) => r.way === way);
  lines.push(`| ${way} | ${s.play === s.seek ? 'equal' : 'differs'} | \`${s.play}\` | ${f((t.seconds * 1e6) / t.steps, 3)} | ${f(t.median_us, 3)} | ${f(t.p95_us, 3)} | ${t.load.start} | ${t.load.end} |`);
}
for (const t of baselines) lines.push(`| ${t.way.replace('_', ' ')} | no seek | | ${f((t.seconds * 1e6) / t.steps, 3)} | ${f(t.median_us, 3)} | ${f(t.p95_us, 3)} | ${t.load.start} | ${t.load.end} |`);
lines.push('', '| way | second hinge (rad/s²) | worked (rad/s²) | error | greatest coupling miss (rad) |', '|---|---|---|---|---|');
for (const row of [...gear, ...gearNotes]) {
  if ('cannot' in row) { lines.push(`| ${row.way} | ${row.cannot} | | | |`); continue; }
  const measured = fit(row.samples.map((s) => [s.t, s.b]));
  const worked = (row.ratio * row.torque) / (row.inertia_a + row.ratio ** 2 * row.inertia_b);
  const name = row.note ? `${row.way}, damped 0.1` : row.way;
  lines.push(`| ${name} | ${f(measured, 4)} | ${f(worked, 4)} | ${f((100 * (measured - worked)) / worked, 3)}% | ${row.coupling_drift_rad.toExponential(1)} |`);
}
console.log(lines.join('\n'));
