import { buildGlb, quat, type NodeSpec, type Track, type V3 } from '../526/evaluation/rig.ts';
import { boxesAt } from '../527/placements/rigs.ts';

export const GAUGES = ['g_idle', 'g_moving', 'g_jump', 'g_attack', 'g_clock'] as const;
export type Gauge = (typeof GAUGES)[number];
export const BONES = ['hips', 'spine', ...GAUGES] as const;
export const CLIPS = ['idle', 'walk', 'run', 'jump', 'attack', 'lean', 'nod'] as const;
export type ClipName = (typeof CLIPS)[number];
export const ATTACK_SPAN = 0.5;
export const NOD_SPAN = 0.5;

const NODES: NodeSpec[] = [
  { name: 'hips', t: [0, 1, 0] },
  { name: 'spine', parent: 'hips', t: [0, 0.3, 0] },
  ...GAUGES.map((name): NodeSpec => ({ name, parent: 'hips', t: [0, 0, 0] })),
];

interface ClipSpec { span: number; gauge: Gauge | null; spine: [number, number][] }
const CLIP: Record<ClipName, ClipSpec> = {
  idle: { span: 2, gauge: 'g_idle', spine: [[0, 0], [2, 0]] },
  walk: { span: 1, gauge: 'g_moving', spine: [[0, 8], [0.5, 12], [1, 8]] },
  run: { span: 1, gauge: 'g_moving', spine: [[0, 20], [0.5, 26], [1, 20]] },
  jump: { span: 1, gauge: 'g_jump', spine: [[0, -15], [1, -15]] },
  attack: { span: ATTACK_SPAN, gauge: 'g_attack', spine: [[0, 40], [ATTACK_SPAN, 40]] },
  lean: { span: 2, gauge: null, spine: [[0, 20], [2, 20]] },
  nod: { span: NOD_SPAN, gauge: null, spine: [[0, 0], [0.1, 10], [NOD_SPAN, 10]] },
};

const X: V3 = [1, 0, 0];
const held = (node: string, v: V3, span: number): Track => ({ node, path: 'translation', times: [0, span], values: [v, v] });

function clipTracks(clip: ClipName): Track[] {
  const { span, gauge, spine } = CLIP[clip];
  const gauges = GAUGES.filter((g) => g !== 'g_clock').map((g) => held(g, g === gauge ? [1, 0, 0] : [0, 0, 0], span));
  const clock: Track = clip === 'attack'
    ? { node: 'g_clock', path: 'translation', times: [0, span], values: [[0, 0, 0], [span, 0, 0]] }
    : held('g_clock', [0, 0, 0], span);
  const turn: Track = { node: 'spine', path: 'rotation', times: spine.map(([t]) => t), values: spine.map(([, d]) => quat(X, d)) };
  return [...gauges, clock, turn];
}

export function statesRigGlb(): Buffer {
  return buildGlb({ nodes: NODES, joints: [...BONES], ...boxesAt(NODES), animations: Object.fromEntries(CLIPS.map((c) => [c, clipTracks(c)])) });
}
