import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FILMS, LABEL, REPO, SHELL_DOC, TIMEOUT, film, groupFailures, none, presentFromShell, presentedClean, putEvidence, runShow, shellScenario,
  snapshotPicture, stock, useBuilds, useTemp, type Film, type JsonObject,
} from './helpers.ts';

const { bin } = useBuilds();
const temp = useTemp();

const SOURCES = ['crates', 'packages', 'adapters'].map((d) => join(REPO, d));
function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    if (e === 'target' || e === 'node_modules' || e === 'dist' || e === 'tests' || e === 'fixtures') continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) sourceFiles(p, out);
    else if (/\.(rs|ts|mts|mjs|js|swift)$/.test(e)) out.push(p);
  }
  return out;
}
function filmNamesInSource(): string[] {
  const words = [...FILMS, 'fixtures/films'];
  return SOURCES.flatMap((d) => sourceFiles(d)).flatMap((p) => {
    const text = readFileSync(p, 'utf8');
    return words.filter((w) => text.includes(w)).map((w) => `${relative(REPO, p)} names ${w}`);
  });
}

function middleFrame(f: Film, document: JsonObject, what: string): string {
  const evidence = temp();
  stock(evidence, f, putEvidence);
  const middle = Math.floor(f.frames / 2) * f.frame;
  const [shown, drawn] = runShow(bin('deep-show full'), shellScenario(evidence, [
    presentFromShell(SHELL_DOC.a, document),
    { call: 'eval', doc: SHELL_DOC.a, t: middle, pixels: true },
  ]), what);
  presentedClean(shown!, `${what}: deep show`);
  const picture = snapshotPicture(evidence, drawn!, `${what}: its frame at ${middle} flicks`);
  expect([picture.width, picture.height], `${what}: the frame draws at the film's size`).toEqual(f.size);
  return Buffer.from(picture.rgba).toString('base64');
}

describe(`${AC[1]} each film renders from its document, with no film-specific code in the app`, () => {
  it(`${AC[1]} no source under crates/, packages/ or adapters/ names a fixture film or tests/fixtures/films`, () => {
    for (const name of FILMS) film(name);
    none(filmNamesInSource(), 'film-specific code in the app');
  }, 120_000);

  for (const name of FILMS) {
    it(`${AC[1]} ${LABEL[name]} holds its group's primitives, deep show presents it with no error, and its middle frame draws at its own size`, () => {
      const f = film(name);
      none(groupFailures(f), `${f.label}: what its group needs`);
      middleFrame(f, f.document, f.label);
    }, TIMEOUT);

    it(`${AC[1]} ${LABEL[name]} under another document ID draws the same middle frame, so nothing is keyed on the film`, () => {
      const f = film(name);
      const renamed = { ...f.document, id: `renamed-${f.name}-twin` };
      expect(middleFrame(f, renamed, `${f.label} renamed`), `${f.label}: the renamed document draws the same pixels`).toBe(middleFrame(f, f.document, f.label));
    }, TIMEOUT);
  }
});
