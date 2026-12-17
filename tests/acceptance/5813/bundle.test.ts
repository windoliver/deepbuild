import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { REPO, baseSide, binPath, buildOn, copiesShipped, filesUnder, freshDir, headSide, onceProblems, sha256, targetDir, type Side } from '../4394/helpers.ts';
import { CORPUS } from '../4378/formula.ts';
import {
  LINKING_VECTOR, MATH_FACE, MATH_FACE_BYTES, RENDER, formulaFigure, geometryOf, mathFace, movedParts, outlineProblems, partsOf, probesFound, refusalProblems, tamper,
} from './helpers.ts';

let head: Side;
let base: Side;
let face: Buffer;
let app = '';
let made = '';

beforeAll(() => {
  head = headSide();
  base = baseSide();
  face = mathFace(base);
  buildOn(head, [LINKING_VECTOR[0], ...RENDER]);
  buildOn(base, [...RENDER]);
  const r = spawnSync(join(REPO, 'scripts', 'app-bundle'), [], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, CARGO_TARGET_DIR: targetDir() },
    // deadline: scripts/app-bundle builds deep-app and wraps it; a hang becomes a failure
    timeout: 3 * 3_600_000,
  });
  made = r.status === 0 ? '' : `scripts/app-bundle exited ${String(r.status)}: ${(r.stderr ?? '').slice(-2000)}`;
  app = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
},
// deadline: cold builds of deep-app and deep-canvas-render at head and deep-canvas-render at the merge base
4 * 3_600_000);

const fontsOf = (bundle: string): string => join(bundle, 'Contents', 'Resources', 'fonts');

describe('#5813 DeepBuild.app ships the math face once, from its font folder, checked against its SHA-256', () => {
  it('#5813.83bd2f3c DeepBuild.app from scripts/app-bundle ships NewCMMath-Regular.otf exactly once, as Contents/Resources/fonts/NewCMMath-Regular.otf, the 1,306,268 bytes of the face', () => {
    expect(made, 'BLOCKED: scripts/app-bundle makes DeepBuild.app').toBe('');
    expect(existsSync(join(app, 'Contents', 'MacOS', 'deep-app')), `${app} holds deep-app`).toBe(true);
    const shipped = copiesShipped(app, new Map([[MATH_FACE, face]]));
    const inside = filesUnder(app).filter((f) => f !== join(fontsOf(app), MATH_FACE)).filter((f) => probesFound(readFileSync(f), face) > 0);
    console.log(`READING ${MATH_FACE} in ${app}: ${JSON.stringify(shipped)}; other files holding its probes: ${JSON.stringify(inside)}`);
    expect(onceProblems(shipped)).toEqual([]);
    expect(shipped[0]!.copies).toEqual([join(fontsOf(app), MATH_FACE)]);
    expect(inside, `no other file of the bundle holds ${MATH_FACE}'s bytes`).toEqual([]);
    const bytes = readFileSync(join(fontsOf(app), MATH_FACE));
    expect([bytes.length, sha256(bytes)]).toEqual([MATH_FACE_BYTES, sha256(face)]);
  },
  // deadline: reading every file of the bundle for the face's probes
  1_200_000);

  it('#5813.83bd2f3c a formula drawn from DeepBuild.app\'s font folder has the merge base\'s outlines, and with one byte of the bundle\'s NewCMMath-Regular.otf flipped it is refused, naming the file, the same on two runs', () => {
    expect(made, 'BLOCKED: scripts/app-bundle makes DeepBuild.app').toBe('');
    const store = freshDir('store');
    const doc = formulaFigure('delimiters', CORPUS['delimiters']!);
    const atBase = partsOf(geometryOf(binPath(base, 'deep-canvas-render'), doc, 'eq', store), "the merge base's delimiters");
    expect(outlineProblems(movedParts(atBase, 0.01), atBase, 'moved').length, 'the outline check refuses the delimiters moved 0.01 u right').toBeGreaterThan(0);
    const copy = join(freshDir('bundle'), 'DeepBuild.app');
    cpSync(app, copy, { recursive: true });
    const exe = join(copy, 'Contents', 'MacOS', 'deep-canvas-render');
    copyFileSync(binPath(head, 'deep-canvas-render'), exe);
    expect(existsSync(join(fontsOf(copy), MATH_FACE)), `the bundle's font folder holds ${MATH_FACE}`).toBe(true);
    const intact = partsOf(geometryOf(exe, doc, 'eq', store), 'the delimiters drawn from the bundle\'s font folder');
    expect(outlineProblems(intact, atBase, 'the delimiters from the bundle\'s font folder')).toEqual([]);
    tamper(join(fontsOf(copy), MATH_FACE));
    const runs = [geometryOf(exe, doc, 'eq', store), geometryOf(exe, doc, 'eq', store)];
    expect(refusalProblems(runs, `the delimiters beside a ${MATH_FACE} with one byte flipped`)).toEqual([]);
  },
  // deadline: copying the bundle and four geometry runs
  1_200_000);
});
