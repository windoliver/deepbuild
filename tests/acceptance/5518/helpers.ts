import { join } from 'node:path';
import { expect } from 'vitest';
import { runPackageAlone } from '../5965/engine.ts';
import { buildsFolder, packagesIn, receiptOf, type Built, type Opened } from '../5965/helpers.ts';
import { hashesOf, type Hashed } from '../5965/projects.ts';
import { FIRST_UID, OWNERS, PRINTED } from './projects.ts';

const pathsNamedIn = (message: string): string[] => [...new Set(message.match(/\bgame\/[\w./-]+\.\w+/g))];

export function expectTheTwoOwnersRefused(opened: Opened, built: Built, checkout: string, before: Hashed[]): void {
  expect(built.verdict, built.told).toBe('FAIL');
  const refusal = built.messages.find((message) => message.includes(FIRST_UID));
  expect(refusal, `one failure names ${FIRST_UID}: ${built.told}`).toBeDefined();
  expect(pathsNamedIn(refusal!), refusal).toEqual(OWNERS);
  expect([built.imports, built.exports], 'the engine\'s import and export starts').toEqual([0, 0]);
  const receipt = receiptOf(built);
  expect([receipt.steps, receipt.package]).toEqual([[], null]);
  expect(packagesIn(opened.home)).toEqual([]);
  expect(hashesOf(checkout), 'the checkout is as it was').toEqual(before);
}

export function expectBothScenesReadTheFirstValue(opened: Opened, built: Built): void {
  expect(built.verdict, built.told).toBe('PASS');
  const ran = runPackageAlone(join(buildsFolder(opened.home), `${receiptOf(built).package!.sha256}.pck`));
  expect(ran.stdout.split('\n'), ran.output).toContain(PRINTED);
}
