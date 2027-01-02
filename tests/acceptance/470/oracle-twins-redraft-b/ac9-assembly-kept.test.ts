import { describe, expect, it } from 'vitest';
import { assembleGlb, boxMesh, judgeKeptAssembly, type NodeData, type Occurrence } from './judge.ts';

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const TURNED_90_ABOUT_Z = [0, -1, 0, 1, 0, 0, 0, 0, 1];

const FILE_PLACEMENTS: Occurrence[] = [
  { name: 'bracket', part: 'bracket', translation: [0.1, 0, 0], rotation: IDENTITY },
  { name: 'bolt-1', part: 'bolt', translation: [0.11, 0, 0.01], rotation: IDENTITY },
  { name: 'bolt-2', part: 'bolt', translation: [0.13, 0, 0.01], rotation: IDENTITY },
  { name: 'bolt-3', part: 'bolt', translation: [0.11, 0, 0.03], rotation: IDENTITY },
  { name: 'bolt-4', part: 'bolt', translation: [0.13, 0, 0.03], rotation: TURNED_90_ABOUT_Z },
];

const BRACKET = boxMesh('bracket', [0, 0, 0], [0.05, 0.005, 0.05]);
const BOLT = boxMesh('bolt', [-0.004, -0.03, -0.004], [0.004, 0, 0.004]);

function keptAssemblyGlb(oneMeshPerBolt: boolean, fourthBoltTurned: boolean): Uint8Array {
  const meshes = oneMeshPerBolt ? [BRACKET, BOLT, BOLT, BOLT, BOLT] : [BRACKET, BOLT];
  const boltMesh = (n: number) => (oneMeshPerBolt ? n : 1);
  const fourth: NodeData = { name: 'bolt-4', mesh: boltMesh(4), translation: [0.03, 0, 0.03] };
  if (fourthBoltTurned) fourth.rotation = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
  const nodes: NodeData[] = [
    { name: 'bracket-assembly', translation: [0.1, 0, 0], children: [1, 2, 3, 4, 5] },
    { name: 'bracket', mesh: 0 },
    { name: 'bolt-1', mesh: boltMesh(1), translation: [0.01, 0, 0.01] },
    { name: 'bolt-2', mesh: boltMesh(2), matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.03, 0, 0.01, 1] },
    { name: 'bolt-3', mesh: boltMesh(3), translation: [0.01, 0, 0.03], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    fourth,
  ];
  return assembleGlb(meshes, nodes, [0]);
}

describe('AC9 #470.16f44991 assembly: keep gives a node per occurrence at the file\'s placements, the bolts sharing one mesh', () => {
  it('AC9 #470.16f44991 keep with one shared bolt mesh at the file\'s placements passes; the planted four meshes, and the planted fourth bolt left unturned, fail', () => {
    expect(judgeKeptAssembly(keptAssemblyGlb(false, true), FILE_PLACEMENTS)).toEqual([]);

    const fourMeshes = judgeKeptAssembly(keptAssemblyGlb(true, true), FILE_PLACEMENTS);
    expect(fourMeshes).toEqual(['bolt: 4 occurrences use 4 meshes, not one shared mesh']);

    const unturned = judgeKeptAssembly(keptAssemblyGlb(false, false), FILE_PLACEMENTS);
    expect(unturned).toHaveLength(1);
    expect(unturned[0]).toMatch(/^bolt-4: placed \S+ m from the file's placement/);
  });
});
