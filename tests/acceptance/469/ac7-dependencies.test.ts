import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO, proof, type Line } from './helpers.ts';

const TOOL = /occt|opencascade|open[-_]cascade|(^|[^a-z])ocp([^a-z]|$)|usd/i;

function linkedTools(cargoLock: string, npmLock: Line): string[] {
  const crates = [...cargoLock.matchAll(/^name = "([^"]+)"$/gm)].map(([, n]) => `crate ${n}`);
  const packages = Object.keys((npmLock.packages ?? {}) as Line).filter(Boolean).map((p) => `package ${p.slice(p.lastIndexOf('node_modules/') + (p.includes('node_modules/') ? 'node_modules/'.length : 0))}`);
  return [...crates, ...packages].filter((n) => TOOL.test(n.slice(n.indexOf(' ') + 1)));
}

const cargoLock = (): string => readFileSync(join(REPO, 'Cargo.lock'), 'utf8');
const npmLock = (): Line => JSON.parse(readFileSync(join(REPO, 'package-lock.json'), 'utf8')) as Line;

describe(`${AC[7]} Neither tool is linked into the app or the canvas, checked from the dependency tree`, () => {
  it(`${AC[7]} no crate in Cargo.lock and no package in package-lock.json is Open CASCADE, its OCP bindings or usd-brep`, () => {
    const found = linkedTools(cargoLock(), npmLock());
    proof('ac7-dependencies.json', found);
    expect(found).toEqual([]);
  });

  it(`${AC[7]} the judge names a planted opencascade-sys crate and a planted occt-import-js package in the dependency tree`, () => {
    const lock = npmLock();
    const planted = { ...lock, packages: { ...(lock.packages ?? {}), 'node_modules/occt-import-js': { version: '0.0.23' } } };
    const found = linkedTools(`${cargoLock()}\n[[package]]\nname = "opencascade-sys"\nversion = "0.2.0"\n`, planted);
    expect(found).toEqual(['crate opencascade-sys', 'package occt-import-js']);
  });
});
