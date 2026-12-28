import { IDENTITY, readGlb, trs, type Vec3 } from '../1988/glb.ts';
import { CHAIN, CHAIN_FRAMES, JOINTS_LISTED, NODE_TRANSLATION, chainFailures, chainGlb, chainTime, keyedRotation, referenceLocals, worldsOf, type Joint, type Locals } from './chain.ts';
import {
  BLUR_SAMPLES, CAMERA, FIGURE_ITEM, PASSES_OF_ONE_TIME, PLAYED, SPOTS, SPOT_OUTER_DEG, SUN, TIMES, VERTICES, figureGlb, frameTime, paletteCountFailures,
  playedOrder, positionFailures, reachedLabel, skinnedReference, soughtOrder, type Reached, type SkinRow,
} from './figure.ts';

const lines: string[] = [];
const say = (s = ''): void => { lines.push(s); };
const named = (failures: string[], names: string[]): string => names.map((n) => `${n}: ${failures.some((f) => f.includes(n)) ? 'named' : 'NOT named'}`).join('; ');

say('# Twins reference for tests/acceptance/526-redraft-a, computed in f64 by twins-reference.ts on this folder\'s own fixtures');
say('# Each block runs the test\'s own check function on what the planted program, as the owner\'s brief defines it, would read.');
say('# Regenerate: node tests/acceptance/526-redraft-a/twins-reference.ts > tests/acceptance/526-redraft-a/TWINS-REFERENCE.txt');
say();

const chain = chainGlb();
const g = readGlb(chain);
const translate = (t: Vec3): number[] => trs(t, [0, 0, 0, 1], [1, 1, 1]);
const twins: Record<string, (t: number) => Locals> = {
  'the program as the criterion says': (t) => referenceLocals(g, t),
  unkeyed_joints_identity: (t) => ({ first: IDENTITY, second: IDENTITY, third: trs(NODE_TRANSLATION.third, keyedRotation(g, t), [1, 1, 1]) }),
  channels_by_position: (t) => {
    const reached = JOINTS_LISTED[CHAIN.indexOf('third')]!;
    const local = (j: Joint): number[] => (j === reached ? trs(NODE_TRANSLATION[j], keyedRotation(g, t), [1, 1, 1]) : translate(NODE_TRANSLATION[j]));
    return { first: local('first'), second: local('second'), third: local('third') };
  },
};
say(`## AC12 #526.d5f99fad: the chain (nodes first, second, third; skin joints listed ${JOINTS_LISTED.join(', ')}; the clip keys node 2, third, only), ${CHAIN_FRAMES} frames at t = n/24 s`);
say(`channels_by_position reads the channel's target node 2 as position 2 of the joints list: ${JOINTS_LISTED[2]}.`);
for (const [name, locals] of Object.entries(twins)) {
  const failures = Array.from({ length: CHAIN_FRAMES }, (_, n) => n).flatMap((n) => {
    const l = locals(chainTime(n));
    return chainFailures(worldsOf(l), referenceLocals(g, chainTime(n)), `frame ${n} (t ${chainTime(n)} s)`);
  });
  const frames = new Set(failures.map((f) => f.split(':')[0]));
  say(`- ${name}: ${failures.length} failures over ${frames.size} of ${CHAIN_FRAMES} frames. ${named(failures, CHAIN.map((j) => `joint ${j}'s own transform`))}`);
  for (const f of failures.slice(0, 3)) say(`    ${f}`);
}
say();

const glb = figureGlb();
const refs = new Map(PLAYED.map((n) => [n, skinnedReference(glb, frameTime(n))]));
say(`## AC11 #526.338d5225: the walking figure, ${refs.get(0)![0]!.positions.length} vertices (${VERTICES} wanted), 20 played times t = n/20 s`);
const realRows: SkinRow[] = [{ pass: 'preskin', item: FIGURE_ITEM, vertices: VERTICES }];
const perPassRows: SkinRow[] = PASSES_OF_ONE_TIME.map((p) => ({ pass: p.endsWith('.') ? `${p}0` : p, item: FIGURE_ITEM, vertices: VERTICES }));
say(`- the program, one time: ${JSON.stringify(paletteCountFailures(realRows, 1, 'one time'))}`);
say(`- the program, ${BLUR_SAMPLES} motion-blur samples: ${JSON.stringify(paletteCountFailures(Array.from({ length: BLUR_SAMPLES }, () => realRows[0]!), BLUR_SAMPLES, 'motion blur'))}`);
const perPass = paletteCountFailures(perPassRows, 1, 'one time under preskin_per_pass');
say('- preskin_per_pass, one time, one row per pass that draws the figure (color and object ID are one pass, `color`; a spot map has face 0):');
for (const f of perPass) say(`    ${f}`);
say(`    ${named(perPass, PASSES_OF_ONE_TIME)}`);

const n = 0.1; const far = SUN.shadow_far;
const splits = [1, 2].map((i) => SUN.split * n * (far / n) ** (i / SUN.cascades) + (1 - SUN.split) * (n + ((far - n) * i) / SUN.cascades));
const slices: [number, number][] = [[n, splits[0]!], [splits[0]!, splits[1]!], [splits[1]!, far]];
const dir = ((): Vec3 => { const d = CAMERA.target.map((x, k) => x - CAMERA.position[k]!) as Vec3; const l = Math.hypot(...d); return d.map((x) => x / l) as Vec3; })();
let fewest = [Infinity, Infinity, Infinity]; let nearest = Infinity; let farthest = -Infinity; let widest = 0;
for (const [, ref] of refs) {
  const depths = ref[0]!.positions.map((p) => (p[0]! - CAMERA.position[0]) * dir[0] + (p[1]! - CAMERA.position[1]) * dir[1] + (p[2]! - CAMERA.position[2]) * dir[2]);
  nearest = Math.min(nearest, ...depths); farthest = Math.max(farthest, ...depths);
  fewest = slices.map(([a, b], k) => Math.min(fewest[k]!, depths.filter((d) => d >= a && d < b).length));
  for (const spot of Object.values(SPOTS)) for (const p of ref[0]!.positions) {
    const v = [p[0]! - spot[0], p[1]! - spot[1], p[2]! - spot[2]];
    widest = Math.max(widest, (Math.acos(-v[1]! / Math.hypot(...v)) * 180) / Math.PI);
  }
}
say(`- the fixture's passes: the sun's 3 cascade slices by the closed form (near ${n} m, shadow_far ${far} m, split ${SUN.split}) are ${slices.map(([a, b]) => `[${a.toFixed(3)}, ${b.toFixed(3)})`).join(', ')} m;`);
say(`  over the 20 played times the figure's vertices lie ${nearest.toFixed(3)} to ${farthest.toFixed(3)} m along the camera's axis, and each slice holds at least ${fewest.join(', ')} of them at every time;`);
say(`  every vertex is within ${widest.toFixed(1)}° of each spot's axis, inside its ${SPOT_OUTER_DEG}° cone; the look's ambient occlusion is on, so the prepass runs.`);

const previous = (run: 'played' | 'sought', order: Reached[]): string[] => order.flatMap((r, i) => {
  const own = skinnedReference(glb, frameTime(r.frame));
  const read = i === 0 ? own : skinnedReference(glb, frameTime(order[i - 1]!.frame));
  return positionFailures(read, own, `${reachedLabel(run, r)}: the pre-skinned buffer read back against the CPU-skinned vertices`);
});
for (const [run, order] of [['sought', soughtOrder()], ['played', playedOrder()]] as const) {
  const failures = previous(run, order);
  const frames = new Set(failures.map((f) => f.split(':')[0]));
  say(`- preskin_previous_palette, ${run} in the order ${order.map((r) => r.frame).join(', ')}: ${frames.size} of ${TIMES} frames fail the read-back (the first drawn uses its own palette and matches)`);
  for (const f of failures.filter((x) => x.includes('vertex')).slice(0, 3)) say(`    ${f}`);
  say(`    a failure matches /reached by a seek from frame \\d+\\): the pre-skinned buffer read back/: ${failures.some((f) => /reached by a seek from frame \d+\): the pre-skinned buffer read back/.test(f))}`);
}
process.stdout.write(`${lines.join('\n')}\n`);
