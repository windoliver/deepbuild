import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import test from 'node:test';
import { DIMS, LOOKS, PACK_DIR, PACK_REL, SCENE_REL, brief, isObj, list, printPack, settle, sha256, shippedStatus, text } from './helpers.mjs';

const FIELDS = '#152 fields';
const CARRIES_CODE = ['libs', 'providers', 'programs', 'layouts'];
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const set = (v) => isObj(v) && Object.keys(v).length > 0;
const offIdentity = (finish, name) => list(finish).some((effect) => set(effect?.[name]));
const drawnFill = (fill) => isObj(fill) && text(fill.kind) && (!['flat', 'gradient'].includes(fill.kind) || fill.offset !== undefined);
const sameMap = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()).toLowerCase() === JSON.stringify(Object.entries(b).sort()).toLowerCase();

function previewOf(id, look, dim) {
  const named = look.preview?.[dim];
  const inside = text(named) && !isAbsolute(named) && !relative(PACK_DIR, join(PACK_DIR, named)).startsWith('..');
  if (!inside || !existsSync(join(PACK_DIR, named))) return { problem: `${id}'s preview names no ${dim} picture inside ${PACK_REL}: ${brief(named, 120)}` };
  const bytes = readFileSync(join(PACK_DIR, named));
  if (!bytes.subarray(0, 4).equals(PNG) && !bytes.subarray(0, 3).equals(JPEG)) return { problem: `${id}'s ${dim} preview, ${named}, is neither a PNG nor a JPEG` };
  return { hash: sha256(bytes) };
}
function hasKey(value, wanted) {
  if (Array.isArray(value)) return value.some((v) => hasKey(v, wanted));
  return isObj(value) && Object.entries(value).some(([k, v]) => k === wanted || hasKey(v, wanted));
}

test(`${FIELDS}: each print@1 look is data over the drawn-look fields, with separations, paper tooth and age, line profiles, drawn fills, print wear and a tone curve, and a preview of the shared test scene in 2D and 3D`, () => {
  const pack = printPack();
  settle(FIELDS, pack.problems);
  const problems = [];
  const previews = new Map();
  for (const id of LOOKS) {
    const look = pack.looks[id];
    const lacks = [];
    if (!Array.isArray(look.separations) || look.separations.length === 0 || !look.separations.every((s) => text(s?.role))) lacks.push('separations, each printing a role');
    if (!text(look.ground?.params?.tooth?.kind)) lacks.push('paper tooth (ground.params.tooth)');
    if (!set(look.ground?.params?.age)) lacks.push('paper age (ground.params.age)');
    if (!Object.values(isObj(look.lines) ? look.lines : {}).some((line) => set(line?.profile))) lacks.push('a line profile (lines.<name>.profile)');
    if (!Object.values(isObj(look.fills) ? look.fills : {}).some(drawnFill)) lacks.push('a drawn fill (a fill that is not flat or a gradient, or one offset from its line)');
    if (!offIdentity(look.finish, 'print_wear')) lacks.push('print wear (finish: print_wear, off its identity)');
    if (!offIdentity(look.finish, 'tone_curve')) lacks.push('a tone curve (finish: tone_curve, off its identity)');
    if (lacks.length) problems.push(`${id} carries no ${lacks.join('; no ')}`);
    if (look.preview?.scene !== SCENE_REL) problems.push(`${id}'s preview is not of the shared test scene, ${SCENE_REL}: ${brief(look.preview?.scene, 120)}`);
    for (const dim of DIMS) {
      const picture = previewOf(id, look, dim);
      if (picture.problem) problems.push(picture.problem);
      else previews.set(picture.hash, [...(previews.get(picture.hash) ?? []), `${id} ${dim}`]);
    }
  }
  problems.push(...[...previews.values()].filter((same) => same.length > 1).map((same) => `${same.join(' and ')} show one picture as their previews`));
  settle(FIELDS, problems);
});

test(`${FIELDS}: print@1 can never carry code or shaders, recolor status or take a screen as a look`, () => {
  const pack = printPack();
  settle(FIELDS, pack.problems);
  const status = shippedStatus();
  const problems = CARRIES_CODE.filter((field) => field in pack.manifest).map((field) => `${PACK_REL}/pack.json carries \`${field}\`, which holds code`);
  if (hasKey(pack.manifest, 'wgsl')) problems.push(`${PACK_REL}/pack.json carries shader text, a \`wgsl\` field`);
  for (const id of LOOKS) {
    if (!sameMap(pack.looks[id].status, status)) problems.push(`${id} recolors status: its status map is not the shipped look's: ${brief(pack.looks[id].status, 300)}`);
    if (list(pack.looks[id].finish).some((effect) => isObj(effect) && 'screen' in effect)) problems.push(`${id} takes a screen in its finish, which stays the screen finish and is no print@1 look`);
  }
  settle(FIELDS, problems);
});
