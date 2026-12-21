import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { none, useBuild, useFolders, type JsonObject } from '../../1938/helpers.ts';
import { CAMERA, markBox, material, sceneOf } from '../../434/export/helpers.ts';
import { AC, TIMEOUT, exportReply, issueText, objOf, profileNamed, receiptOf, shippedProfiles } from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const NOT_STATED = 'not stated';

interface Out { profile: string; file: string; format: string; reads: 'gltf' | 'usd' | '3mf' | 'none' }
const OUTPUTS: Record<string, Out> = {
  gltf: { profile: 'gltf', file: 'cube.glb', format: 'glb', reads: 'gltf' },
  usda: { profile: 'usd', file: 'cube.usda', format: 'usda', reads: 'usd' },
  usdc: { profile: 'usd', file: 'cube.usdc', format: 'usdc', reads: 'usd' },
  usdz: { profile: 'usdz', file: 'cube.usdz', format: 'usdz', reads: 'usd' },
  threemf: { profile: 'print', file: 'cube.3mf', format: '3mf', reads: '3mf' },
  stl: { profile: 'print', file: 'cube.stl', format: 'stl', reads: 'none' },
  obj: { profile: 'obj', file: 'cube.obj', format: 'obj', reads: 'none' },
  ply: { profile: 'ply', file: 'cube.ply', format: 'ply', reads: 'none' },
};

const cube = (): JsonObject => sceneOf('cube-436', {
  cam: CAMERA,
  resin: material({ base_color: [0.8, 0.8, 0.8, 1], roughness: 0.6 }),
  cube: markBox([0.02, 0.02, 0.02], [0, 0.01, 0], { material: 'resin' }),
});
const outputsIn = (dir: string): JsonObject => ({
  outputs: Object.fromEntries(Object.entries(OUTPUTS).map(([name, o]) => [name, { profile: o.profile, file: join(dir, o.file), format: o.format }])),
});

const UNIT_NAMES: Record<string, string> = { m: 'm', meter: 'm', metre: 'm', cm: 'cm', centimeter: 'cm', mm: 'mm', millimeter: 'mm', micron: 'um', inch: 'in', foot: 'ft' };
const axis = (v: unknown): string => String(v ?? '').replace(/^\+/, '').toUpperCase();
const unit = (v: unknown): string => UNIT_NAMES[String(v ?? '').toLowerCase()] ?? String(v ?? '');
const fromMetersPerUnit = (m: number): string => ({ 1: 'm', 0.01: 'cm', 0.001: 'mm' } as Record<number, string>)[m] ?? `${m} m`;

function usdDeclares(path: string): { up: string; unit: string } {
  const r = spawnSync('/usr/bin/usdcat', [path], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  expect(r.status, `usdcat reads ${path}: ${(r.stderr ?? '').slice(0, 1000)}`).toBe(0);
  const up = /upAxis\s*=\s*"([XYZ])"/.exec(r.stdout)?.[1] ?? 'Y';
  const perUnit = /metersPerUnit\s*=\s*([0-9.eE+-]+)/.exec(r.stdout)?.[1];
  return { up, unit: fromMetersPerUnit(perUnit === undefined ? 0.01 : Number(perUnit)) };
}
function threeMfDeclares(path: string): { up: string; unit: string } {
  const r = spawnSync('/usr/bin/unzip', ['-p', path, '3D/3dmodel.model'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  expect(r.status, `unzip reads 3D/3dmodel.model from ${path}: ${(r.stderr ?? '').slice(0, 1000)}`).toBe(0);
  const model = /<model\b[^>]*>/.exec(r.stdout)?.[0] ?? '';
  return { up: 'Z', unit: unit(/\bunit="([a-z]+)"/.exec(model)?.[1] ?? 'millimeter') };
}
function declared(o: Out, path: string): { up: string; unit: string } | undefined {
  if (o.reads === 'gltf') return { up: 'Y', unit: 'm' };
  if (o.reads === 'usd') return usdDeclares(path);
  if (o.reads === '3mf') return threeMfDeclares(path);
  return undefined;
}

describe(`${AC[22]} each output's receipt names its up axis and unit as the file declares them, or "not stated" with the profile's assumed values`, () => {
  it(`${AC[22]} a 20 mm cube written as glTF, USDA, USDC, USDZ, 3MF, STL, OBJ and PLY has a receipt row for each naming the file's up axis and unit, or "not stated" with the profile's assumed values`, () => {
    const profiles = shippedProfiles(show(), folder());
    const evidence = folder();
    const dir = folder();
    const receipt = receiptOf(exportReply(show(), evidence, cube(), join(dir, 'cube.glb'), outputsIn(dir)), 'the cube');
    const rows = objOf(receipt['outputs']);
    const failures: string[] = [];
    for (const [name, o] of Object.entries(OUTPUTS)) {
      const row = objOf(rows[name]);
      const path = join(dir, o.file);
      if (!existsSync(path) || readFileSync(path).length === 0) { failures.push(`the export wrote no ${o.file}`); continue; }
      const file = declared(o, path);
      if (file) {
        if (axis(row['up']) !== file.up) failures.push(`${o.file}'s receipt names up ${String(row['up'])}, where the file declares ${file.up}`);
        if (unit(row['unit']) !== file.unit) failures.push(`${o.file}'s receipt names the unit ${String(row['unit'])}, where the file declares ${file.unit}`);
        continue;
      }
      const assumed = objOf(row['assumed']);
      const profile = profileNamed(profiles, o.profile).value;
      if (row['up'] !== NOT_STATED || row['unit'] !== NOT_STATED) failures.push(`${o.file}'s receipt names up ${String(row['up'])} and unit ${String(row['unit'])}, not "${NOT_STATED}", for a format that can't state them`);
      if (axis(assumed['up']) === '' || axis(assumed['up']) !== axis(profile['up'])) failures.push(`${o.file}'s receipt assumes up ${String(assumed['up'])}, not its profile ${o.profile}'s ${String(profile['up'])}`);
      if (unit(assumed['unit']) === '' || unit(assumed['unit']) !== unit(profile['units'])) failures.push(`${o.file}'s receipt assumes the unit ${String(assumed['unit'])}, not its profile ${o.profile}'s ${String(profile['units'])}`);
    }
    none(failures, `${AC[22]}: the cube's eight outputs`);
  }, TIMEOUT);

  it(`${AC[22]} a planted export whose receipt leaves out the STL's unit fails, naming cube.stl`, () => {
    shippedProfiles(show(), folder());
    const evidence = folder();
    const dir = folder();
    const reply = exportReply(show(), evidence, cube(), join(dir, 'cube.glb'), outputsIn(dir), 'receipt_drops_unit');
    const failures: string[] = [];
    if (reply['outcome'] !== 'failed') failures.push(`receipt_drops_unit is ${String(reply['outcome'])}, not failed: ${JSON.stringify(reply).slice(0, 1500)}`);
    if (!issueText(reply).some((t) => t.includes('cube.stl'))) failures.push(`no issue names cube.stl: ${JSON.stringify(reply['issues'] ?? null).slice(0, 1500)}`);
    none(failures, `${AC[22]}: receipt_drops_unit`);
  }, TIMEOUT);
});
