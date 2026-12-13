import { ATLAS, HEAD_FACES, accessorBytes, baseColorImage, bigGrid, character, fanAndSquares, imageOf, insideHead, pngOf, quadGrid, regeneratedMap, sourceMap, unpackGlb, type Glb, type Json } from './gltf.ts';
import {
  PLUGIN_ID, PRICE, TOOL, allEvents, decoded, deep, eventsAfter, file, isObject, job, lastPos, meshArgs, onMesh, openWorld, outputOf, sha256, shaOf, show, statusOf,
  stored, testPlugin, type World,
} from './helpers.ts';

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const brief = (o: { text: string }): string => o.text.slice(0, 900);
export const KINDS = ['mesh', 'texture', 'rig', 'animate', 'drawing'];

export async function judgeQuad(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(plant ? { plant } : {}); } catch (e) { return [message(e)]; }
  const low = fanAndSquares();
  const quads = quadGrid();
  w.provider.script = (stage, body) => ({ files: { glb: stage === 'rig' ? character() : String(body.prompt).includes('quads') ? quads : low } });
  const lowRun = await job(w, meshArgs('a clay figure, roughly made'));
  const quadRun = await job(w, meshArgs('a clay figure, remeshed in quads'));
  if (statusOf(lowRun) !== 'done' || statusOf(quadRun) !== 'done') return [`BLOCKED: the mesh runs that make the rig's inputs aren't done: ${brief(lowRun)} ${brief(quadRun)}`];
  const since = await lastPos(w.hub);
  const rigsBefore = w.provider.submits.filter((s) => s.stage === 'rig').length;
  const from = w.provider.hits.length;
  const refused = await job(w, onMesh('rig', {}, { sha256: shaOf(lowRun, 'mesh') }));
  const hits = w.provider.hits.slice(from);
  const reason = String(refused.value.reason ?? '');
  if (refused.value.status !== 'failed' || refused.value.check !== 'mesh.quad_ratio' || refused.value.outcome !== 'failed') out.push(`the rig of a mesh with quad ratio 0.25 isn't refused by the input check mesh.quad_ratio: ${brief(refused)}`);
  if (!reason.includes('0.25') || !/remesh/.test(reason) || !/quad/.test(reason)) out.push(`the rig's refusal doesn't name the ratio 0.25 and a remesh in quad mode as the fix: ${reason.slice(0, 600)}`);
  if (hits.length || w.provider.submits.filter((s) => s.stage === 'rig').length > rigsBefore) out.push(`the rig of a mesh with quad ratio 0.25 reached the provider: ${hits.map((h) => `${h.method} ${h.path}`).join(', ')}`);
  const spent = (await eventsAfter(w, since)).filter((e) => /^spend\.(reserved|charged)$/.test(e.kind) || e.kind === 'ask.created');
  if (spent.length) out.push(`the refused rig reserved, charged or asked: ${spent.map((e) => e.kind).join(', ')}`);
  const ahead = await job(w, onMesh('rig', {}, { sha256: shaOf(quadRun, 'mesh') }));
  const sent = w.provider.submits.filter((s) => s.stage === 'rig').at(-1);
  if (statusOf(ahead) !== 'done') out.push(`the rig of the quad-remeshed twin isn't done: ${brief(ahead)}`);
  if (!sent || sha256(decoded(sent.body.mesh)) !== shaOf(quadRun, 'mesh')) out.push(`the rig of the quad-remeshed twin didn't send its mesh ${shaOf(quadRun, 'mesh')} to the provider`);
  return out;
}

export const ACTION = { action: 'walks four steps and waves', duration: 4, loop: false, root: 'travel' };

export async function judgeAnimate(): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(); } catch (e) { return [message(e)]; }
  const made = await job(w, meshArgs('a hiker with a backpack'));
  if (statusOf(made) !== 'done') return [`BLOCKED: the mesh run that makes the character isn't done: ${brief(made)}`];
  const r = await job(w, onMesh('animate', { motion: ACTION }, { sha256: shaOf(made, 'mesh') }));
  if (statusOf(r) !== 'done') return [`the animate run for "${ACTION.action}" isn't done: ${brief(r)}`];
  const names = Object.keys(isObject(r.value.outputs) ? r.value.outputs : {}).sort();
  if (names.join(',') !== 'clip,record') out.push(`the animate run's outputs are ${names.join(', ')}, not one clip and its record`);
  const clip = stored(w, shaOf(r, 'clip'));
  let parsed: Glb | undefined;
  try { parsed = clip ? unpackGlb(clip) : undefined; } catch { parsed = undefined; }
  if (!clip || sha256(clip) !== shaOf(r, 'clip') || !parsed?.json.animations?.length) out.push(`the evidence store holds no clip .glb with an animation under ${shaOf(r, 'clip') || 'no hash'}`);
  const m = (outputOf(r, 'clip')?.made_by ?? {}) as Json;
  if (m.model !== w.descriptor.model) out.push(`the clip's made_by names the model ${show(m.model)}, not ${show(w.descriptor.model)}`);
  if (JSON.stringify(m.action) !== JSON.stringify(ACTION)) out.push(`the clip's made_by names the action ${show(m.action)}, not ${show(ACTION)}`);
  if (m.input?.mesh !== shaOf(made, 'mesh')) out.push(`the clip's made_by names the input ${show(m.input)}, not the character ${shaOf(made, 'mesh')}`);
  if (!Array.isArray(m.tasks) || !m.tasks.some((t: Json) => t.stage === 'animate')) out.push(`the clip's made_by records no animate task: ${show(m.tasks)}`);
  const sent = w.provider.submits.find((s) => s.stage === 'animate');
  if (!sent || sent.body.action !== ACTION.action || sent.body.duration !== 4 || sent.body.loop !== false || sent.body.root !== 'travel') out.push(`the provider got no animate call for "${ACTION.action}", 4 s, no loop, root travel: ${show(sent?.body ? { ...sent.body, mesh: undefined } : null)}`);
  return out;
}

export async function judgeKinds(): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(); } catch (e) { return [message(e)]; }
  const listed = async (): Promise<Json[]> => { const l = await job(w, { op: 'list' }); return Array.isArray(l.value.kinds) ? l.value.kinds as Json[] : []; };
  const kinds = await listed();
  for (const kind of KINDS) {
    const k = kinds.find((x) => x.kind === kind);
    const t = (k?.tools as Json[] | undefined)?.find((x) => x.tool === TOOL);
    if (!k || k.plugin !== PLUGIN_ID) out.push(`deep_job lists no kind ${kind} registered by ${PLUGIN_ID}: ${show(k ?? null, 300)}`);
    else if (!t) out.push(`deep_job lists ${kind} without its tool ${TOOL}: ${show(k.tools, 300)}`);
    else if (Math.abs(Number(t.cost?.usd) - PRICE[kind]!) > 1e-9) out.push(`deep_job lists ${TOOL} for ${kind} at ${show(t.cost)}, not $${PRICE[kind]}`);
  }
  const second = await deep(w, ['install', testPlugin(w, 'second', { 'tool/char.glb': character() })]);
  if (second.code !== 0) out.push(`the test plug-in's second mesh tool gen-second@1.0.0 didn't install: ${second.out}`);
  const mesh = (await listed()).find((x) => x.kind === 'mesh');
  const tools = ((mesh?.tools ?? []) as Json[]).map((t) => `${String(t.tool)} by ${String(t.plugin)}`);
  if (!tools.includes(`gen-second@1.0.0 by test/meshgen-second`) || !tools.includes(`${TOOL} by ${PLUGIN_ID}`)) out.push(`deep_job lists mesh with ${tools.join(', ') || 'no tool'}, not gen-second@1.0.0 beside ${TOOL}`);
  const rival = await deep(w, ['install', testPlugin(w, 'rival')]);
  if (rival.code === 0) out.push('a test plug-in\'s second registration of the job kind mesh was installed');
  else if (!rival.out.includes('mesh') || !rival.out.includes(PLUGIN_ID)) out.push(`the second registration of mesh was refused without naming the kind mesh and ${PLUGIN_ID}, which holds it: ${rival.out}`);
  const after = (await listed()).find((x) => x.kind === 'mesh');
  if (after?.plugin !== PLUGIN_ID) out.push(`after the refused registration deep_job lists mesh by ${show(after?.plugin)}`);
  return out;
}

const FORWARD = [0, -0.70710678, 0, 0.70710678];
const transformOf = (n: Json): string => JSON.stringify({ t: n.translation ?? null, r: n.rotation ?? null, s: n.scale ?? null, m: n.matrix ?? null });

export function facingFailures(delivered: Glb, mesh: Glb): string[] {
  const out: string[] = [];
  const nodes = mesh.json.nodes as Json[];
  const fi = nodes.findIndex((n) => n.name === 'forward');
  const roots = (mesh.json.scenes?.[mesh.json.scene ?? 0]?.nodes ?? []) as number[];
  const was = ((delivered.json.scenes?.[delivered.json.scene ?? 0]?.nodes ?? []) as number[]).map((i) => String(delivered.json.nodes[i].name)).sort();
  if (fi < 0) out.push('the mesh has no new root node named forward');
  else {
    const f = nodes[fi]!;
    if (roots.length !== 1 || roots[0] !== fi) out.push(`the forward node isn't the scene's one root: roots ${show(roots)}`);
    if (!Array.isArray(f.rotation) || f.rotation.some((v: number, i: number) => Math.abs(v - FORWARD[i]!) > 1e-6)) out.push(`the forward node's rotation is ${show(f.rotation)}, not ${show(FORWARD)}`);
    const children = ((f.children ?? []) as number[]).map((i) => String(nodes[i]?.name)).sort();
    if (children.join(',') !== was.join(',')) out.push(`the forward node's children are ${children.join(', ')}, not the delivered roots ${was.join(', ')}`);
  }
  for (const d of delivered.json.nodes as Json[]) {
    const m = nodes.find((n) => n.name === d.name);
    if (!m || transformOf(m) !== transformOf(d)) out.push(`node ${String(d.name)}'s transform differs from what the provider delivered`);
  }
  const prim = (g: Glb) => g.json.meshes?.[0]?.primitives?.[0]?.attributes?.POSITION;
  if (prim(mesh) === undefined || !accessorBytes(mesh, prim(mesh)).equals(accessorBytes(delivered, prim(delivered)))) out.push('the positions of mesh body primitive 0 differ from what the provider delivered');
  const ibm = (g: Glb) => g.json.skins?.[0]?.inverseBindMatrices;
  if (ibm(mesh) === undefined || !accessorBytes(mesh, ibm(mesh)).equals(accessorBytes(delivered, ibm(delivered)))) out.push('the inverse bind matrices of skin 0 differ from what the provider delivered');
  const da = delivered.json.animations?.[0];
  const ma = (mesh.json.animations ?? []).find((a: Json) => a.name === da?.name);
  ((da?.channels ?? []) as Json[]).forEach((c, i) => {
    const mc = ma?.channels?.[i];
    const ds = da.samplers[c.sampler];
    const ms = mc ? ma.samplers[mc.sampler] : undefined;
    const same = mc && ms && nodes[mc.target.node]?.name === delivered.json.nodes[c.target.node].name && mc.target.path === c.target.path
      && accessorBytes(mesh, ms.input).equals(accessorBytes(delivered, ds.input)) && accessorBytes(mesh, ms.output).equals(accessorBytes(delivered, ds.output));
    if (!same) out.push(`animation ${String(da.name)} channel ${i} differs from what the provider delivered`);
  });
  return out;
}

export async function judgeFacing(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld({ descriptor: (d) => { d.forward = '+x'; }, ...(plant ? { plant } : {}) }); } catch (e) { return [message(e)]; }
  const delivered = character({ animation: 'wave' });
  w.provider.script = () => ({ files: { glb: delivered } });
  const r = await job(w, meshArgs('a fencer en garde'));
  if (statusOf(r) !== 'done') return [`the mesh run from a provider whose pinned forward axis is +X isn't done: ${brief(r)}`];
  const mesh = stored(w, shaOf(r, 'mesh'));
  const kept = stored(w, shaOf(r, 'delivered'));
  if (!mesh || !kept) return [`the evidence store holds no mesh or delivered output: ${brief(r)}`];
  if (!kept.equals(delivered)) out.push('delivered isn\'t the .glb exactly as the provider delivered it');
  out.push(...facingFailures(unpackGlb(delivered), unpackGlb(mesh)));
  const forward = outputOf(r, 'mesh')?.made_by?.forward;
  if (JSON.stringify(forward) !== JSON.stringify({ delivered: '+x', now: '+z' })) out.push(`the mesh's made_by records the forward axes ${show(forward)}, not {delivered: "+x", now: "+z"}`);
  return out;
}

export async function judgeUnknownAxis(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(plant ? { plant } : {}); } catch (e) { return [message(e)]; }
  const bytes = character();
  const path = file(w, 'brought.glb', bytes);
  const sha = sha256(bytes);
  for (const [kind, params] of [['rig', {}], ['animate', { motion: { action: 'waves', duration: 2 } }]] as const) {
    const from = w.provider.hits.length;
    const r = await job(w, onMesh(kind, params, { path }));
    const hits = w.provider.hits.slice(from);
    if (r.value.status !== 'BLOCKED' || r.value.check !== 'mesh.forward' || !JSON.stringify(r.value.cause ?? '').includes(sha)) out.push(`the ${kind} call on ${sha}, a mesh with no recorded forward axis, isn't BLOCKED by mesh.forward naming it: ${brief(r)}`);
    if (hits.length) out.push(`the ${kind} call on ${sha}, a mesh with no recorded forward axis, reached the provider: ${hits.map((h) => `${h.method} ${h.path}`).join(', ')}`);
  }
  return out;
}

export async function judgeEdit(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(plant ? { plant } : {}); } catch (e) { return [message(e)]; }
  const source = character({ map: sourceMap() });
  const regenerated = regeneratedMap();
  w.provider.script = () => ({ files: { glb: character({ map: regenerated }), base_color: pngOf(regenerated) } });
  const path = file(w, 'source.glb', source);
  const edit = { of: sha256(source), region: { faces: HEAD_FACES }, padding: 4 };
  const r = await job(w, onMesh('texture', { prompt: 'a red helmet', edit }, { path }));
  if (statusOf(r) !== 'done') return [`the texture edit isn't done: ${brief(r)}`];
  const mapBytes = stored(w, shaOf(r, 'map'));
  const regionBytes = stored(w, shaOf(r, 'region'));
  const meshBytes = stored(w, shaOf(r, 'mesh'));
  if (!mapBytes || !regionBytes || !meshBytes) return [`the texture edit kept no mesh, map or region: ${brief(r)}`];
  const before = sourceMap();
  const result = imageOf(mapBytes);
  if (result.width !== ATLAS || result.height !== ATLAS) return [`the result map is ${result.width}×${result.height}, not the source's ${ATLAS}×${ATLAS}`];
  let changed = 0;
  for (let y = 0; y < ATLAS; y++) for (let x = 0; x < ATLAS; x++) {
    if (insideHead(x, y, 5)) continue;
    const i = (y * ATLAS + x) * 4;
    if (result.data[i] !== before.data[i] || result.data[i + 1] !== before.data[i + 1] || result.data[i + 2] !== before.data[i + 2] || result.data[i + 3] !== before.data[i + 3]) changed++;
  }
  if (changed) out.push(`${changed} texels outside the region's UV charts, dilated by the padding, differ from the source's`);
  const own = baseColorImage(unpackGlb(meshBytes));
  if (!own || Buffer.compare(Buffer.from(own.data), Buffer.from(result.data)) !== 0) out.push('the textured mesh\'s own base colour map isn\'t the map output');
  const region = imageOf(regionBytes);
  let shown = 0;
  for (let y = 0; y < region.height; y++) for (let x = 0; x < region.width; x++) {
    const i = (y * region.width + x) * 4;
    if (region.data[i + 3] !== 255) continue;
    shown++;
    if (!insideHead(x, y, 5) || region.data[i] !== result.data[i] || region.data[i + 1] !== result.data[i + 1] || region.data[i + 2] !== result.data[i + 2]) { out.push(`the region picture shows texel ${x},${y} outside the region or not in the result's colour`); break; }
  }
  if (region.width !== ATLAS || region.height !== ATLAS || shown < 64 * 64) out.push(`the region picture is ${region.width}×${region.height} with ${shown} texels shown, not the map's size holding the region`);
  const pick = String(r.value.pick ?? '');
  const ask = (await allEvents(w.hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === pick);
  const ref = String(ask?.data.pinned_to?.ref ?? '');
  let pictures: Json[] = [];
  try { pictures = (JSON.parse(String(stored(w, ref) ?? '')) as Json).pictures as Json[]; } catch { pictures = []; }
  if (!ask || ask.data.kind !== 'taste' || ask.data.pinned_to?.kind !== 'evidence') out.push(`the done edit's pick ${pick || '(none)'} is no taste ask pinned to evidence in the record`);
  else if (pictures?.[0]?.sha256 !== shaOf(r, 'region') || pictures?.[1]?.sha256 !== shaOf(r, 'map')) out.push(`the pick's pictures are ${show(pictures)}, not the region then the result map`);
  return out;
}

export interface Timed { done: boolean; wall: number; provider: number; downloads: number; store: number; text: string }
export async function timedRun(w: World, prompt: string): Promise<Timed> {
  const from = w.provider.submits.length;
  const t0 = performance.now();
  const r = await job(w, meshArgs(prompt));
  const t1 = performance.now();
  const s = w.provider.submits[from];
  const polls = w.provider.polls.filter((p) => p.task === s?.task && p.status === 'succeeded');
  const downloads = w.provider.downloads.filter((d) => d.task === s?.task && d.status === 200);
  const provider = s && polls.length ? polls.at(-1)!.at - s.at : NaN;
  const lastByte = downloads.length ? Math.max(...downloads.map((d) => d.done)) : NaN;
  return { done: statusOf(r) === 'done', wall: t1 - t0, provider, downloads: downloads.reduce((n, d) => n + (d.done - d.at), 0), store: t1 - lastByte, text: r.text.slice(0, 600) };
}
export const fiftyMegabytes = (): Buffer => bigGrid(1024);

export async function judgePolls(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(plant ? { plant } : {}); } catch (e) { return [message(e)]; }
  w.provider.script = () => ({ files: { glb: character() }, polls: [{ retryAfter: 7 }, {}] });
  const r = await job(w, meshArgs('a sentry on watch'));
  if (statusOf(r) !== 'done') out.push(`the mesh run whose task the provider reports running twice isn't done: ${brief(r)}`);
  const s = w.provider.submits[0];
  const polls = w.provider.polls.filter((p) => p.task === s?.task);
  if (!s || polls.length < 3) return [...out, `the provider saw ${polls.length} polls of its task, not three`];
  const gaps = [polls[1]!.at - polls[0]!.at, polls[2]!.at - polls[1]!.at];
  if (gaps[0]! < 6950) out.push(`the tool polled ${(gaps[0]! / 1000).toFixed(1)} s after its last poll, where Retry-After said 7 s`);
  if (gaps[1]! < 4950) out.push(`the tool polled ${(gaps[1]! / 1000).toFixed(1)} s after its last poll, sooner than 5 s`);
  return out;
}
