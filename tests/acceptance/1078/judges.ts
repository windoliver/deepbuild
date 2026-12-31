import { isObject, ladderName, type JsonObject, type JsonValue, type LadderName } from '../945/judges.ts';

export const MODULE = 'skin';
export const PART_ISSUE = 1078;
export const LEAST = 4;
export const FEATURES = [
  'skin.clip', 'skin.mask', 'skin.root', 'skin.plants', 'skin.bone_channel', 'skin.look_at', 'skin.reach2', 'skin.limit', 'skin.pose', 'skin.weights', 'skin.vertices',
] as const;
export type Feature = (typeof FEATURES)[number];

const POSE_ARRAYS = { pose: 'quat', pose_positions: 'vec3', pose_scales: 'vec3' } as const;
const BONE_FIELD = /^items\/([^/#]+)#[^/#]+\/at\/(?:rot|pos|scale)(?:\/\d+)?$/;
const MOUTH = 'mouth';
const GLB_MAGIC = 0x46546c67;

export type Models = (sha: string) => JsonObject | null;

export function modelOf(bytes: Buffer): JsonObject | null {
  const glb = bytes.length > 20 && bytes.readUInt32LE(0) === GLB_MAGIC;
  const text = glb ? bytes.subarray(20, 20 + bytes.readUInt32LE(12)) : bytes;
  try { const json = JSON.parse(text.toString('utf8')) as JsonValue; return isObject(json) ? json : null; } catch { return null; }
}

const objects = (value: JsonValue | undefined): JsonObject[] => (Array.isArray(value) ? value.filter(isObject) : []);
const texts = (value: JsonValue | undefined): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);
const numbers = (value: JsonValue | undefined): number[] => (Array.isArray(value) ? value.filter((v): v is number => typeof v === 'number') : []);
const table = (value: JsonValue | undefined): JsonObject => (isObject(value) ? value : {});
const rows = (value: JsonValue | undefined): JsonObject[] => Object.values(table(value)).filter(isObject);
const itemOf = (document: JsonObject, id: JsonValue | undefined): JsonObject => (typeof id === 'string' ? table(table(document['items'])[id]) : {});
const paramsOf = (item: JsonObject): JsonObject => table(item['params']);

function modelOfItem(item: JsonObject, models: Models): JsonObject | null {
  const sha = paramsOf(item)['sha256'];
  return item['kind'] === 'mesh.asset@1' && typeof sha === 'string' ? models(sha) : null;
}

function placedNodes(model: JsonObject, node: JsonValue | undefined): number[] {
  const nodes = objects(model['nodes']);
  if (typeof node === 'number') return [node];
  if (typeof node === 'string') return [nodes.findIndex((n) => n['name'] === node)];
  const scene = isObject(node) && typeof node['scene'] === 'number' ? node['scene'] : 0;
  const reached = new Set<number>();
  const left = numbers(objects(model['scenes'])[scene]?.['nodes']);
  while (left.length) {
    const at = left.pop()!;
    if (reached.has(at)) continue;
    reached.add(at);
    left.push(...numbers(nodes[at]?.['children']));
  }
  return [...reached];
}

function drawsASkin(item: JsonObject, models: Models): boolean {
  const model = modelOfItem(item, models);
  if (!model) return false;
  const [nodes, skins] = [objects(model['nodes']), objects(model['skins'])];
  return placedNodes(model, paramsOf(item)['node']).some((at) => {
    const [mesh, skin] = [nodes[at]?.['mesh'], nodes[at]?.['skin']];
    return typeof mesh === 'number' && typeof skin === 'number' && numbers(skins[skin]?.['joints']).length > 0;
  });
}

function shown(document: JsonObject, id: string): boolean {
  const passed = new Set<string>();
  let at: string | undefined = id;
  while (at !== undefined && !passed.has(at)) {
    passed.add(at);
    const item = itemOf(document, at);
    if (item['visible'] === false) return false;
    at = typeof item['parent'] === 'string' ? item['parent'].split('#')[0] : undefined;
  }
  return true;
}

export function skinnedItemsOf(document: JsonObject, models: Models): string[] {
  return Object.keys(table(document['items'])).filter((id) => drawsASkin(itemOf(document, id), models)).sort();
}

export const drawnSkinnedItemsOf = (document: JsonObject, models: Models): string[] => skinnedItemsOf(document, models).filter((id) => shown(document, id));

function targetNamesOf(model: JsonObject | null): string[] {
  return objects(model?.['meshes']).flatMap((mesh) => {
    const count = Math.max(0, ...objects(mesh['primitives']).map((p) => (Array.isArray(p['targets']) ? p['targets'].length : 0)));
    const names = texts(table(mesh['extras'])['targetNames']);
    return Array.from({ length: count }, (_, k) => names[k] ?? String(k));
  });
}

function animationMovesABone(model: JsonObject | null, animation: JsonValue | undefined): boolean {
  if (!model || typeof animation !== 'string') return false;
  const joints = new Set(objects(model['skins']).flatMap((skin) => numbers(skin['joints'])));
  const named = objects(model['animations']).filter((a) => a['name'] === animation);
  return named.some((a) => objects(a['channels']).some((c) => { const node = table(c['target'])['node']; return typeof node === 'number' && joints.has(node); }));
}

function playsAnAssetClip(document: JsonObject, placement: JsonObject, skinned: ReadonlySet<string>, models: Models): boolean {
  const item = table(placement['slots'])['item'];
  if (typeof item !== 'string' || !skinned.has(item) || placement['influence'] === 0) return false;
  if (table(paramsOf(itemOf(document, item))['skin'])['pose'] === 'bind') return false;
  const clip: JsonObject = typeof placement['clip'] === 'string' ? table(table(document['clips'])[placement['clip']]) : {};
  const from = table(clip['from_asset']);
  const asset = typeof from['asset'] === 'string' ? table(table(document['assets'])[from['asset']])['sha256'] : undefined;
  return typeof asset === 'string' && animationMovesABone(models(asset), from['animation']);
}

function limitedToBones(document: JsonObject, placement: JsonObject, models: Models): boolean {
  const item = itemOf(document, table(placement['slots'])['item']);
  const faces = new Set([MOUTH, ...targetNamesOf(modelOfItem(item, models))]);
  return [...texts(placement['only']), ...texts(placement['except'])].some((name) => !faces.has(name.split('#').at(-1)!));
}

function followsACurve(document: JsonObject, placement: JsonObject): boolean {
  return itemOf(document, table(table(placement['root'])['along'])['curve'])['kind'] === 'curve@1';
}

const listsFootfalls = (placement: JsonObject): boolean => isObject(placement['plants']) && !(Array.isArray(placement['plants']['bones']) && texts(placement['plants']['bones']).length === 0);

function posedFromLogic(document: JsonObject, item: JsonObject): boolean {
  return Object.entries(POSE_ARRAYS).some(([field, type]) => {
    const pose = table(paramsOf(item)[field]);
    const [logic, ...array] = typeof pose['array'] === 'string' ? pose['array'].split('.') : [];
    const from = itemOf(document, logic);
    const written = table(table(paramsOf(from)['writes'])[array.join('.')]);
    return from['kind'] === 'logic@1' && written['type'] === type && (pose['bones'] === 'all' || texts(pose['bones']).length > 0);
  });
}

function weighsATarget(document: JsonObject, id: string, models: Models): boolean {
  const item = itemOf(document, id);
  const targets = targetNamesOf(modelOfItem(item, models));
  const given = table(paramsOf(item)['weights']);
  const written = [...rows(document['channels']), ...rows(document['drivers'])].map((w) => w['target']);
  return targets.some((name) => (given[name] !== undefined && given[name] !== null && given[name] !== 0) || written.includes(`items/${id}/params/weights/${name}`));
}

export function featuresOf(document: JsonObject, models: Models): Feature[] {
  const ids = Object.keys(table(document['items']));
  const skinned = new Set(skinnedItemsOf(document, models));
  const placements = rows(document['placements']).filter((p) => playsAnAssetClip(document, p, skinned, models));
  const onABone = (address: JsonValue | undefined): boolean => {
    const [item, bone] = typeof address === 'string' ? address.split('#') : [];
    return item !== undefined && skinned.has(item) && bone !== undefined && bone !== '';
  };
  const constrains = (kind: string): boolean => rows(document['constraints']).some((c) => c['kind'] === kind && onABone(c['owner']) && c['influence'] !== 0);
  const writesABone = (row: JsonObject): boolean => { const m = typeof row['target'] === 'string' ? BONE_FIELD.exec(row['target']) : null; return m !== null && skinned.has(m[1]!); };
  const drawsVertices = (id: string): boolean => {
    const of = table(paramsOf(itemOf(document, id))['vertices'])['of'];
    return itemOf(document, id)['kind'] === 'mark.point@1' && shown(document, id) && typeof of === 'string' && skinned.has(of.split('#')[0]!);
  };
  const used: Record<Feature, boolean> = {
    'skin.clip': placements.length > 0,
    'skin.mask': placements.some((p) => limitedToBones(document, p, models)),
    'skin.root': placements.some((p) => followsACurve(document, p)),
    'skin.plants': placements.some(listsFootfalls),
    'skin.bone_channel': [...rows(document['channels']), ...rows(document['drivers'])].some(writesABone),
    'skin.look_at': constrains('look_at'),
    'skin.reach2': constrains('reach2'),
    'skin.limit': constrains('limit'),
    'skin.pose': [...skinned].some((id) => posedFromLogic(document, itemOf(document, id))),
    'skin.weights': ids.some((id) => weighsATarget(document, id, models)),
    'skin.vertices': ids.some(drawsVertices),
  };
  return FEATURES.filter((feature) => used[feature]);
}

export function skinLadderFailures(names: readonly string[]): string[] {
  const failures: string[] = [];
  const parsed = names.map((n) => ladderName(n)).filter((n): n is LadderName => n !== null && n.module === MODULE);
  if (parsed.length < LEAST) failures.push(`the ladder holds ${parsed.length} examples in ${MODULE}, fewer than ${LEAST}`);
  const taken = parsed.map((n) => n.number);
  for (let number = 1; number <= Math.max(LEAST, ...taken); number++) {
    const count = taken.filter((n) => n === number).length;
    if (number <= LEAST ? count !== 1 : count > 1) failures.push(`the ladder holds ${count} examples named ${MODULE}_${String(number).padStart(2, '0')}_<idea>, not one`);
  }
  return failures;
}

export function noSkinFailures(examples: readonly { name: string; document: JsonObject }[], models: Models): string[] {
  return examples.filter((e) => drawnSkinnedItemsOf(e.document, models).length === 0).map((e) => `${e.name}: its document draws no skinned mesh.asset@1`);
}

export interface SkinUser { name: string; uses: readonly string[] }
export interface PartReport { verdict: JsonValue | undefined; uncovered: readonly string[]; entries: readonly { entry: string; examples: JsonValue | undefined }[] }

export const usersOf = (entry: string, users: readonly SkinUser[]): string[] => users.filter((u) => u.uses.includes(entry)).map((u) => u.name).sort();

export function unusedFailures(expected: readonly string[], users: readonly SkinUser[]): string[] {
  return expected.filter((entry) => usersOf(entry, users).length === 0).map((entry) => `${entry}: a listed feature, yet no ${MODULE} example uses it`);
}

export function partReportFailures(expected: readonly string[], users: readonly SkinUser[], report: PartReport): string[] {
  const failures: string[] = [];
  for (const entry of expected) {
    const listed = report.entries.filter((r) => r.entry === entry);
    if (listed.length !== 1) { failures.push(`${entry}: the ${MODULE} part's coverage report holds ${listed.length === 0 ? 'no entry' : `${listed.length} entries`} for it, not one`); continue; }
    const names = usersOf(entry, users);
    if (JSON.stringify(texts(listed[0]!.examples).sort()) !== JSON.stringify(names)) failures.push(`${entry}: the report says ${JSON.stringify(listed[0]!.examples ?? null)} use it, yet by their stored documents ${JSON.stringify(names)} do`);
  }
  for (const row of report.entries) if (!expected.includes(row.entry)) failures.push(`${row.entry}: the ${MODULE} part's coverage report counts it, yet it is no listed feature`);
  const unused = expected.filter((entry) => usersOf(entry, users).length === 0).sort();
  if (JSON.stringify([...report.uncovered].sort()) !== JSON.stringify(unused)) failures.push(`the report's uncovered ${JSON.stringify(report.uncovered)} are not the features no ${MODULE} example uses, ${JSON.stringify(unused)}`);
  const verdict = unused.length === 0 ? 'PASS' : 'FAIL';
  if (report.verdict !== verdict) failures.push(`the report's verdict is ${JSON.stringify(report.verdict ?? null)}, not ${verdict}, with ${JSON.stringify(unused)} uncovered`);
  return failures;
}
