import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { BLOCK, CHAIR, CHAIR_PARTS, LEVEL, TURNED_CRATE, assetScene, blockScene, fromAsset, on, roadScene, staticWorld } from '../../tests/acceptance/927/fixtures.ts';
import { ALPHA, DOC, scenario } from '../../tests/acceptance/411/helpers.ts';

type J = Record<string, any>;
const cam = (position: number[], target: number[]): J => ({ id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 45, near: 0.05, far: 200 } });
const store = (ev: string, sha: string, b64: string): void => {
  mkdirSync(join(ev, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(ev, sha.slice(0, 2), sha.slice(2)), Buffer.from(b64, 'base64'));
};
const framed = (s: { scene: J; world: string }, keep: string[], position: number[], target: number[], drawn: Record<string, number> = {}): J => {
  const ev = process.env.EV!;
  const worlds = Object.fromEntries(Object.entries(s.scene['worlds'] as J).filter(([k]) => keep.includes(k)));
  const { ['physics.assets']: assets, ...rest } = s.scene;
  const shas = Object.keys((assets ?? {}) as J);
  for (const sha of shas) store(ev, sha, (assets as J)[sha]);
  let order = 100;
  const meshes = Object.fromEntries(Object.entries(drawn).map(([name, node]) => [`drawn_${name}`, { id: `drawn_${name}`, name: `drawn ${name}`, order: `a${order++}`, kind: 'mesh.asset@1', params: { sha256: shas[0], node } }]));
  return { ...rest, size: [960, 540], worlds, items: { ...(s.scene['items'] as J), ...meshes, cam: cam(position, target) } };
};
const calls = (doc: J, t: string): J[] => [
  { call: 'deep_show', session: ALPHA.id, doc: DOC.a, document: doc, t, size: [960, 540], include: ['issues', 'pixels'] },
  { call: 'deep_show', session: ALPHA.id, doc: DOC.a, document: doc, t, size: [960, 540], include: ['issues', 'pixels'], mode: 'physics_shapes' },
];

it('writes the #927 deep-show scenarios', () => {
  const ev = process.env.EV!;
  const scenes: Record<string, J> = {
    road: framed(roadScene(), ['track'], [0, 30, 36], [0, 0, 2]),
    roadclose: framed(roadScene(), ['track'], [19.5, 2.6, 4.5], [15, 0.3, -0.5]),
    block: framed(on(blockScene(), 'drop_12'), ['drop_12'], [5, 4, 6], [1, 0.8, 1], { block: 0 }),
    crate: framed(assetScene([TURNED_CRATE], { crate_w: staticWorld({ crate: { kind: 'box', from: fromAsset(TURNED_CRATE, 'crate') } }) }), ['crate_w'], [2, 1.6, 2.4], [0, 0.4, 0], { crate: 0 }),
    chair: framed(assetScene([CHAIR], { chair_w: staticWorld({ chair: { kind: 'box', from: fromAsset(CHAIR, CHAIR_PARTS) } }) }), ['chair_w'], [1.2, 1.1, 1.5], [0, 0.3, 0], { seat: 0, leg_1: 1, leg_2: 2, leg_3: 3, leg_4: 4 }),
    level: framed(assetScene([LEVEL], { level_w: staticWorld({ floor: { kind: 'mesh', from: fromAsset(LEVEL, 'floor') }, pillar: { kind: 'convex', from: fromAsset(LEVEL, 'pillar') } }) }), ['level_w'], [0, 14, 18], [0, 0, 0], { floor: 0, pillar: 2 }),
  };
  for (const [name, doc] of Object.entries(scenes)) {
    const t = name === 'block' ? '3s' : '1s';
    writeFileSync(`${ev}/../${name}.scenario.json`, `${JSON.stringify(scenario(ev, { [DOC.a]: null }, calls(doc, t)))}\n`);
  }
  const drop = framed(on(blockScene(), 'drop_12'), ['drop_6', 'drop_12', 'drop_17'], [6.5, 4.2, 8], [1, 1.5, 1], { block: 0 });
  const frames = Array.from({ length: 36 }, (_, k) => ({ call: 'deep_show', session: ALPHA.id, doc: DOC.a, document: drop, t: `${(k * 0.04).toFixed(2)}s`, size: [960, 540], include: ["issues", "pixels"], mode: 'physics_shapes' }));
  writeFileSync(`${ev}/../drop.scenario.json`, `${JSON.stringify(scenario(ev, { [DOC.a]: null }, frames))}\n`);
  void BLOCK;
});
