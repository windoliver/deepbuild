import { accelerationOf, angularAccelerationOf, ANSWERS, answerOf, CAPS, DESIGN_DOCS, driftPercentOf, errorPercent, PROBE, RATE_HZ, RUN_STEPS, SPIKE, stretchMmOf, SUBSTEPS, WAYS, workedAngularAcceleration } from './spike.mjs';

const G = 9.81;
const SHARE = { rope: 0.97, force: 0.999, coupling: 0.998 };
const WOBBLE_M = { rope: 0.003, force: 0.0004, coupling: 0 };
const LOAD = { start: 12.4, end: 11.9 };
const KINEMATIC_LINE = 'Gear, rack, pulley and path run only in kinematic mode';
const CAPS_SENTENCE = 'It runs a gear and a pulley joint in dynamic mode as a coupling inside one articulation, and rack and path joints only in kinematic mode.';
const PROPOSED_LINE = 'Gear and pulley run in dynamic mode as a coupling inside one articulation; rack and path run only in kinematic mode';
const DRAFT = `${SPIKE}/draft.md`;
const worldPath = (way, m1) => `${SPIKE}/worlds/${way}-${m1}.json`;
const times = (steps) => Array.from({ length: steps + 1 }, (_, k) => k / RATE_HZ);

function pulleyRun(way, m1) {
  const a = answerOf({ m1, m2: 1 }, G) * SHARE[way];
  const w = WOBBLE_M[way];
  const samples = times(RUN_STEPS).map((t) => ({
    t,
    heavy: { p: [0.25, 1 - 0.5 * a * t * t, 0], v: [0, -a * t, 0] },
    light: { p: [-0.25, 1 + 0.5 * a * t * t - w * (1 - Math.cos(40 * t)), 0], v: [0, a * t - 40 * w * Math.sin(40 * t), 0] },
  }));
  return { way, m1, m2: 1, world: worldPath(way, m1), ground: { heavy: [0.25, 2, 0], light: [-0.25, 2, 0] }, samples };
}

function gearRun(way, ratio, share) {
  const row = { way, ratio, torque: 1, inertia_a: 0.02, inertia_b: 0.05, world: `${SPIKE}/worlds/gear-${way}.json` };
  const alpha = workedAngularAcceleration(row) * share;
  return { ...row, samples: times(RUN_STEPS).map((t) => ({ t, b: 0.5 * alpha * t * t })) };
}

function record() {
  return {
    main: 'a'.repeat(40),
    machine: { model: 'Mac17,10', chip: 'Apple M5 Max', cores: 18 },
    probe: { source: [`${PROBE}/src/main.rs`], lock: `${PROBE}/Cargo.lock` },
    g: G,
    pulley: WAYS.flatMap((way) => Object.keys(ANSWERS).map((m1) => pulleyRun(way, Number(m1)))),
    seeks: [
      { way: 'rope', step: 30, play: 'r30', seek: 'r30' },
      { way: 'force', step: 30, play: 'f30', seek: 'f30' },
      { way: 'coupling', step: 30, play: 'c30', seek: 'c30-restored' },
    ],
    step_times: [
      { way: 'rope', world: worldPath('rope', 2), steps: 6000, seconds: 0.3, load: { ...LOAD } },
      { way: 'force', world: worldPath('force', 5), steps: 60000, seconds: 0.12, load: { ...LOAD } },
      { way: 'coupling', world: worldPath('coupling', 20), steps: 60000, seconds: 0.18, load: { ...LOAD } },
    ],
    gear: [
      { way: 'rope', cannot: 'A rope over a peg of friction 0 turns no hinge.' },
      gearRun('force', 2, 0.99),
      gearRun('coupling', 0.5, 0.97),
    ],
    recommendation: { way: 'coupling', fields: ['ratio', 'of', 'articulated'], caps: CAPS_SENTENCE, fixtures: ['atwood_2_1', 'gear_pair_2_1'], draft: DRAFT },
    design_line: { line: KINEMATIC_LINE, call: 'put to the owner', proposed: PROPOSED_LINE },
  };
}

function report(r) {
  const pulley = r.pulley.map((run) => {
    const a = accelerationOf(run);
    const answer = ANSWERS[run.m1];
    return `| ${run.way} | ${run.m1}:1 | ${a.toFixed(3)} | ${answer.toFixed(3)} | ${errorPercent(a, answer).toFixed(2)} | ${stretchMmOf(run).toFixed(2)} | ${driftPercentOf(run, r.g).toFixed(2)} |`;
  });
  const seeks = WAYS.map((way) => {
    const seek = r.seeks.find((row) => row.way === way);
    const time = r.step_times.find((row) => row.way === way);
    return `| ${way} | ${seek.play === seek.seek ? 'equal' : 'differs'} | ${((time.seconds * 1e6) / time.steps).toFixed(2)} | ${time.load.start.toFixed(1)} |`;
  });
  const gear = r.gear.map((row) => ('cannot' in row ? `| ${row.way} | ${row.cannot} | | |` : `| ${row.way} | ${angularAccelerationOf(row).toFixed(3)} | ${workedAngularAcceleration(row).toFixed(3)} | ${errorPercent(angularAccelerationOf(row), workedAngularAcceleration(row)).toFixed(2)} |`));
  return [
    '# Spike #4242: two weights over a pulley in dynamic mode, three ways',
    '',
    '## The pulley',
    '',
    '| way | ratio | acceleration m/s² | answer m/s² | error % | greatest stretch mm | drift % of the fall |',
    '|---|---|--:|--:|--:|--:|--:|',
    ...pulley,
    '',
    '## Seeks and step times',
    '',
    '| way | seek to 0.25 s | µs a step | load |',
    '|---|---|--:|--:|',
    ...seeks,
    '',
    '## The gear pair',
    '',
    '| way | second hinge rad/s² | worked rad/s² | error % |',
    '|---|---|--:|--:|',
    ...gear,
    '',
    '## For the owner',
    '',
    `The design's line "${KINEMATIC_LINE}" would read: ${PROPOSED_LINE}.`,
    '',
  ].join('\n');
}

const draft = [
  '# Gear and pulley joints in dynamic mode, as a coupling inside one articulation',
  '',
  '### Scope',
  '- A gear joint\'s `ratio` and `of`, and the `articulated` hinges it joins, run in dynamic mode',
  '',
  '### Acceptance criteria',
  `- [ ] caps() declares: ${CAPS_SENTENCE}`,
  '- [ ] The kit gains `atwood_2_1` and `gear_pair_2_1`',
  '',
].join('\n');

export function wellFormed() {
  const r = record();
  const files = new Map([
    [`${PROBE}/src/main.rs`, 'fn main() {}\n'],
    [`${PROBE}/Cargo.lock`, '[[package]]\nname = "rapier3d"\nversion = "0.36.1"\n'],
    [DRAFT, draft],
    ...r.pulley.map((run) => [run.world, JSON.stringify({ kind: 'physics.world@1', step_rate: RATE_HZ, substeps: SUBSTEPS })]),
  ]);
  const atMainFiles = new Map([
    [DESIGN_DOCS[0], `**Semantics:** ${KINEMATIC_LINE}, because Rapier lacks them.\n`],
    [DESIGN_DOCS[1], '- **Joints:** fixed, ball, hinge.\n'],
    [CAPS, '"It runs gear, rack, pulley and path joints only in kinematic mode.",\n'],
  ]);
  const spike = { record: r, report: report(r), files, read: (path) => spike.files.get(path) ?? null, atMain: (path) => atMainFiles.get(path) ?? null };
  return spike;
}
