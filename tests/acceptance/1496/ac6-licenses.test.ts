import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_FACES, FIXTURES, FONT_DIR, LOOK, REPO, TIMEOUT, accepted, arr, embeddable, expectedFace, faceCount, faceOrder, fileOf, fsType, graphemes, lookOf,
  obj, run, scratch, sfnt, shippedIds, str, useBin, withFsType,
} from './helpers.ts';

const render = useBin('deep-canvas-render');
const text = useBin('deep-text');
const dir = scratch('ac6');

const LICENSES: Record<string, RegExp[]> = {
  'OFL-1.1': [/SIL OPEN FONT LICENSE/i, /Version 1\.1/i],
  'Apache-2.0': [/Apache License/i, /Version 2\.0/i],
  MIT: [/Permission is hereby granted, free of charge/i],
  'BSD-3-Clause': [/Redistribution and use in source and binary forms/i, /Neither the name/i],
  'CC0-1.0': [/CC0 1\.0/i],
};

interface Face { file: string; family: string; license: string; licenseFile: string }
function bundledFaces(): Face[] {
  const [answer] = run(text(), ['fonts'], [{}]);
  return arr(accepted(answer!, 'deep-text fonts')['faces'], 'faces').map((v, i) => {
    const f = obj(v, `faces[${i}]`);
    return { file: str(f['file'], 'file'), family: str(f['family'], 'family'), license: str(f['license'], 'license'), licenseFile: str(f['license_file'], 'license_file') };
  });
}
const newFaces = (): Face[] => bundledFaces().filter((f) => !BASE_FACES.includes(basename(f.file)));

function fontCheck(folder: string, faces: Face[]): string[] {
  const out: string[] = [];
  for (const face of faces) {
    const name = basename(face.file);
    const markers = LICENSES[face.license];
    if (!markers) out.push(`${name}: license ${JSON.stringify(face.license)} isn't one that allows embedding`);
    if (dirname(face.licenseFile) !== dirname(face.file)) out.push(`${name}: its license file ${face.licenseFile} isn't beside it`);
    const licensePath = join(folder, basename(face.licenseFile));
    if (!existsSync(licensePath)) out.push(`${name}: its license file ${basename(face.licenseFile)} is missing`);
    else if (markers && !markers.every((m) => m.test(readFileSync(licensePath, 'utf8')))) out.push(`${name}: ${basename(face.licenseFile)} isn't the ${face.license} text`);
    const facePath = join(folder, name);
    if (!existsSync(facePath)) { out.push(`${name}: the face file is missing`); continue; }
    const bytes = readFileSync(facePath);
    for (let i = 0; i < faceCount(bytes); i++) {
      const type = fsType(sfnt(bytes, i));
      if (!embeddable(type)) out.push(`${name} face ${i}: its embedding bits (OS/2 fsType ${type === null ? 'missing' : `0x${type.toString(16).padStart(4, '0')}`}) don't allow embedding`);
    }
  }
  return out;
}

describe('#1496 AC6 every new face has its license file and an embedding bit that allows embedding; a planted face without them fails the font check, naming the file', () => {
  it('AC6 the faces that draw the seven scripts are new bundled faces, each with its license file beside it and embedding bits that allow embedding, and every shipped look names each with embed: true and its license', () => {
    const faces = newFaces();
    const files = faces.map((f) => basename(f.file));
    const order = faceOrder(lookOf(render(), LOOK));
    const problems: string[] = [];
    for (const f of FIXTURES) {
      const g = graphemes(f.text).find((x) => f.letters.test(x))!;
      const face = expectedFace(order, g);
      if (face === null || !files.includes(face)) problems.push(`${f.script}: ${JSON.stringify(g)} is drawn from ${face ?? 'no face'}, not a new bundled face`);
    }
    problems.push(...fontCheck(join(REPO, FONT_DIR), faces));
    for (const id of shippedIds(render())) {
      const look = lookOf(render(), id);
      for (const [name, entry] of Object.entries(look.fonts)) {
        const face = faces.find((x) => basename(x.file) === fileOf(look, name));
        if (!face) continue;
        const e = obj(entry, `${id}: fonts.${name}`);
        if (e['embed'] !== true || e['license'] !== face.license) problems.push(`${id}: fonts.${name} names ${basename(face.file)} with embed ${String(e['embed'])} and license ${String(e['license'])}`);
      }
    }
    expect(problems).toEqual([]);
  }, TIMEOUT);

  it('AC6 each new face copied without its license file and with restricted embedding bits fails the font check, naming its file', () => {
    const faces = newFaces();
    expect(faces.length, 'new faces are bundled').toBeGreaterThan(0);
    const planted = join(dir, 'fonts');
    mkdirSync(planted, { recursive: true });
    for (const f of faces) writeFileSync(join(planted, basename(f.file)), withFsType(readFileSync(join(REPO, FONT_DIR, basename(f.file))), 0x0002));
    const found = fontCheck(planted, faces);
    for (const f of faces) {
      expect(found.some((p) => p.startsWith(basename(f.file)) && /license file .* is missing/.test(p)), `${basename(f.file)}: the missing license file is named`).toBe(true);
      expect(found.some((p) => p.startsWith(basename(f.file)) && /embedding bits/.test(p)), `${basename(f.file)}: the restricted embedding bits are named`).toBe(true);
    }
  }, TIMEOUT);
});
