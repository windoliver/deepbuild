import {
  BLUR_SAMPLES, CHAIN_FRAMES, CHAIN_FPS, CHARACTER, FPS, NAMED, PLAN, VERTICES, WALK, boneFailures, chainGlb, chainWorlds, characterGlb, paletteFailures, reachOf, readbackFailures, skinnedPositions,
  type ChainProgram, type PaletteRow,
} from './reference.ts';

const lines: string[] = [];
const say = (s: string): void => { lines.push(s); };
const judged = (twin: keyof typeof NAMED, failures: string[]): void => {
  const missing = NAMED[twin].filter((n) => !failures.some((f) => f.includes(n)));
  say(`${twin}: ${failures.length} failure${failures.length === 1 ? '' : 's'}; names ${NAMED[twin].join(', ')}: ${missing.length === 0 ? 'all named' : `MISSING ${missing.join(', ')}`}`);
  for (const f of failures.slice(0, 6)) say(`  ${f}`);
  if (failures.length > 6) say(`  … ${failures.length - 6} more`);
};

say('AC11 #526.338d5225, the count on the pass-count frame (no motion blur, one evaluated time)');
const passes = ['prepass', 'color', 'cascade.0', 'cascade.1', 'cascade.2', 'local.spot_a.0', 'local.spot_b.0'];
const program: PaletteRow[] = [{ pass: 'preskin', item: CHARACTER, vertices: VERTICES }];
const blurred: PaletteRow[] = Array.from({ length: BLUR_SAMPLES }, () => ({ pass: 'preskin', item: CHARACTER, vertices: VERTICES }));
say(`the program as the criterion states it: ${paletteFailures(program, 1, 'one frame').length} failures; under ${BLUR_SAMPLES} blur samples: ${paletteFailures(blurred, BLUR_SAMPLES, 'the blurred frame').length} failures`);
const perPass: PaletteRow[] = passes.map((pass) => ({ pass, item: CHARACTER, vertices: VERTICES }));
judged('preskin_per_pass', paletteFailures(perPass, 1, 'frame 6'));

say('');
say(`AC11 #526.338d5225, the readback over the plan ${PLAN.join(', ')} at ${FPS} fps`);
const glb = characterGlb();
const at = PLAN.map((n) => skinnedPositions(glb, WALK, n / FPS));
const real = PLAN.flatMap((frame, k) => readbackFailures({ frame, reach: reachOf(PLAN, k), preskin: at[k]!, cpu: at[k]!, want: at[k]! }));
say(`the program as the criterion states it: ${real.length} failures`);
const previous = PLAN.flatMap((frame, k) => readbackFailures({ frame, reach: reachOf(PLAN, k), preskin: at[Math.max(0, k - 1)]!, cpu: at[k]!, want: at[k]! }));
judged('preskin_previous_palette', previous);
say(`  the seeked frames among them: ${previous.filter((f) => f.includes('seeked')).map((f) => f.slice(0, f.indexOf(':'))).join('; ')}`);

say('');
say(`AC12 #526.d5f99fad, the chain's bones at ${CHAIN_FRAMES} frames of ${CHAIN_FPS} fps`);
const chain = chainGlb();
const run = (p: ChainProgram): string[] => Array.from({ length: CHAIN_FRAMES }, (_, n) => n).flatMap((n) => boneFailures(n, chainWorlds(chain, n / CHAIN_FPS, p), chainWorlds(chain, n / CHAIN_FPS, 'gltf')));
say(`the program as the criterion states it: ${run('gltf').length} failures`);
judged('unkeyed_joints_identity', run('unkeyed_joints_identity'));
judged('channels_by_position', run('channels_by_position'));

console.log(lines.join('\n'));
