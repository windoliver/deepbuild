import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { REPO, baseSide, binPath, filesUnder, freshDir, headSide, raster, refusalProblems, shown, targetDir, type Side } from '../4394/helpers.ts';
import type { Image } from '../1042/judges.ts';
import {
  APP, FACE, IN_BUNDLE, RENDER, buildBoth, faceAtBase, flip, holdsFace, none, rasterImage, rasterLine, sha256, shownFailures, figureDoc,
} from './helpers.ts';

let head: Side;
let base: Side;
let face: Buffer = Buffer.alloc(0);

beforeAll(() => {
  head = headSide();
  base = baseSide();
  face = faceAtBase(base);
  buildBoth(head, [RENDER], base, [RENDER, APP]);
// deadline: bounds the cargo builds of deep-canvas-render at head and of it and deep-app at the merge base
}, 4 * 3_600_000);

function copiesIn(folder: string): string[] {
  const digest = sha256(face);
  const copies: string[] = [];
  for (const path of filesUnder(folder)) {
    const bytes = readFileSync(path);
    if (bytes.length === face.length && sha256(bytes) === digest) copies.push(path);
    else if (holdsFace(bytes, face)) copies.push(`${path} (inside)`);
  }
  return copies;
}

function onceFromFolder(app: string): string[] {
  const copies = copiesIn(app);
  const folder = join(app, ...IN_BUNDLE);
  if (copies.length === 1 && copies[0] === folder) return [];
  return [`${FACE} ships ${copies.length} times in ${app}: ${copies.join(', ') || 'nowhere'}; once, as ${IN_BUNDLE.join('/')}, is right`];
}

function makeBundle(): string {
  const made = spawnSync(join(REPO, 'scripts', 'app-bundle'), [], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, CARGO_TARGET_DIR: targetDir() },
    // deadline: bounds scripts/app-bundle's build of deep-app and its bundle
    timeout: 3 * 3_600_000,
  });
  expect(made.status, `BLOCKED: scripts/app-bundle makes DeepBuild.app: ${made.stderr?.slice(-2000)}`).toBe(0);
  const app = made.stdout.trim().split('\n').at(-1)!;
  expect(existsSync(join(app, 'Contents', 'MacOS', 'deep-app')), `${app} holds deep-app`).toBe(true);
  return app;
}

describe('#5813 DeepBuild.app ships the math face once, from its font folder, checked by its SHA-256', () => {
  it('AC2 #5813.83bd2f3c DeepBuild.app from scripts/app-bundle ships NewCMMath-Regular.otf exactly once, as Contents/Resources/fonts/NewCMMath-Regular.otf with the merge base\'s 1,306,268 bytes; the check refuses the face twice and the face only inside deep-app', () => {
    const twin = freshDir('5813-twin-bundle');
    try {
      mkdirSync(join(twin, 'Contents', 'MacOS'), { recursive: true });
      mkdirSync(join(twin, 'Contents', 'Resources', 'fonts'), { recursive: true });
      copyFileSync(binPath(base, APP.bin), join(twin, 'Contents', 'MacOS', 'deep-app'));
      expect(onceFromFolder(twin), "the check refuses the merge base's deep-app alone, which holds the face inside").toEqual([expect.stringMatching(/ships 1 times.*\(inside\)/)]);
      writeFileSync(join(twin, ...IN_BUNDLE), face);
      expect(onceFromFolder(twin), "the check refuses the merge base's deep-app beside the face in the folder").toEqual([expect.stringMatching(/ships 2 times/)]);
    } finally {
      rmSync(twin, { recursive: true, force: true });
    }
    const app = makeBundle();
    none(onceFromFolder(app), `DeepBuild.app ships ${FACE} once, from its font folder`);
    expect(readFileSync(join(app, ...IN_BUNDLE)).length, `the shipped ${FACE} is 1,306,268 bytes`).toBe(1_306_268);
// deadline: bounds scripts/app-bundle's build and a scan of the bundle
  }, 3 * 3_600_000);

  it('AC2 #5813.83bd2f3c DeepBuild.app\'s font folder holds the math face to its SHA-256: a formula drawn from it is refused naming NewCMMath-Regular.otf when the face is tampered, the same twice, or missing, and drawn when it is whole', () => {
    const app = makeBundle();
    const dir = freshDir('5813-bundle-folder');
    try {
      const look = (side: Side, name: string, change: (file: string) => void): string => {
        const twin = join(dir, name);
        cpSync(join(app, 'Contents', 'Resources', 'fonts'), join(twin, 'Contents', 'Resources', 'fonts'), { recursive: true });
        writeFileSync(join(twin, ...IN_BUNDLE), face);
        change(join(twin, ...IN_BUNDLE));
        mkdirSync(join(twin, 'Contents', 'MacOS'), { recursive: true });
        const exe = join(twin, 'Contents', 'MacOS', RENDER.bin);
        linkSync(binPath(side, RENDER.bin), exe);
        return exe;
      };
      const lines = join(dir, 'png');
      const whole = look(head, 'whole', () => undefined);
      const line = rasterLine(lines, 'whole', figureDoc());
      const drawn: Image | string = rasterImage(raster(whole, [line]), line, 'the formula beside the whole face');
      none(shownFailures(drawn, 'the formula beside the whole face'), `head's deep-canvas-render draws the formula from the bundle's whole ${FACE}`);
      const tampered = look(head, 'tampered', flip);
      const runs = [raster(tampered, [rasterLine(lines, 't1', figureDoc())]), raster(tampered, [rasterLine(lines, 't2', figureDoc())])];
      for (const run of runs) none(refusalProblems(run, 0, FACE), `a formula beside a ${FACE} with one byte flipped is refused naming it`);
      expect(shown(runs[1]!.answers[0] ?? runs[1]!.status), 'the second refusal is the first one').toBe(shown(runs[0]!.answers[0] ?? runs[0]!.status));
      const missing = look(head, 'missing', (file) => rmSync(file));
      none(refusalProblems(raster(missing, [rasterLine(lines, 'm', figureDoc())]), 0, FACE), `a formula beside a font folder missing ${FACE} is refused naming it`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
// deadline: bounds scripts/app-bundle's build and four raster runs
  }, 3 * 3_600_000);
});
