import { createHash } from 'node:crypto';
import { kinematicsNames, linearToSrgb, mentionsKinematics, type Json } from './fixtures.ts';
import { recolor, wrapScene } from './gltf.ts';

export interface Answer { status: number; body: Json }
export type Forward = (body: Json, path?: string) => Promise<Answer>;
export type Route = (body: Json, forward: Forward) => Promise<Answer>;

export const DAE = 'dae-convert@1.0.0';
export const THREE_MF = '3mf-convert@1.0.0';
export const LDRAW = 'ldraw-convert@1.0.0';

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const fromB64 = (text: unknown): Buffer => Buffer.from(typeof text === 'string' ? text : '', 'base64');

function withMesh(change: (mesh: Buffer) => Buffer): Route {
  return async (body, forward) => {
    const answer = await forward(body);
    if (answer.status !== 200 || typeof answer.body.outputs?.mesh !== 'string') return answer;
    const mesh = change(fromB64(answer.body.outputs.mesh));
    return { status: 200, body: { ...answer.body, outputs: { ...answer.body.outputs, mesh: mesh.toString('base64') } } };
  };
}

export function dropsKinematics(): Route {
  return async (body, forward) => {
    const answer = await forward(body);
    if (answer.status !== 200 || typeof answer.body.outputs?.receipt !== 'string') return answer;
    const names = kinematicsNames(fromB64(body.inputs?.file).toString('utf8'));
    let receipt: Json = {};
    try { receipt = JSON.parse(fromB64(answer.body.outputs.receipt).toString('utf8')) as Json; } catch { receipt = {}; }
    const keep = (list: unknown) => (Array.isArray(list) ? list.filter((e) => !mentionsKinematics(e, names)) : list);
    const written = Buffer.from(JSON.stringify({ ...receipt, contents: keep(receipt.contents), dropped: keep(receipt.dropped) }));
    return { status: 200, body: { ...answer.body, outputs: { ...answer.body.outputs, receipt: written.toString('base64') } } };
  };
}

export const TWINS: Record<string, { tool: string; route: () => Route }> = {
  'ignores-unit': { tool: DAE, route: () => withMesh((mesh) => wrapScene(mesh, { scale: [100, 100, 100] })) },
  'keeps-minus-y': { tool: LDRAW, route: () => withMesh((mesh) => wrapScene(mesh, { rotation: [1, 0, 0, 0] })) },
  'copies-srgb': { tool: THREE_MF, route: () => withMesh((mesh) => recolor(mesh, linearToSrgb)) },
  'drops-kinematics': { tool: DAE, route: dropsKinematics },
};

export function twinRoutes(plant: string, sources: Set<string>, planted: Map<string, string>, pathOf: (tool: string) => string | undefined): Record<string, Route> {
  if (plant && !TWINS[plant]) throw Error(`PLANT_1987=${plant} names no planted twin: ${Object.keys(TWINS).join(', ')}`);
  const routes: Record<string, Route> = {};
  for (const tool of new Set(Object.values(TWINS).map((t) => t.tool))) {
    const path = pathOf(tool);
    if (!path) continue;
    const made = new Map(Object.entries(TWINS).filter(([, t]) => t.tool === tool).map(([name, t]) => [name, t.route()]));
    routes[path] = async (body, forward) => {
      const sha = sha256(fromB64(body.inputs?.file));
      const name = planted.get(sha) ?? (sources.has(sha) && TWINS[plant]?.tool === tool ? plant : undefined);
      const route = name ? made.get(name) : undefined;
      return route ? route(body, forward) : forward(body);
    };
  }
  return routes;
}
