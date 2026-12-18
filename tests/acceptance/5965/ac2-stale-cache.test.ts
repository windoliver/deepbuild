import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, it } from 'vitest';
import { importAsTheAuthor } from './engine.ts';
import { TIMEOUT, build, checkoutOf, expectAMessage, openHostWithTheEngine, packagesIn, projectInputs, receiptOf } from './helpers.ts';
import { PROJECT, TEXTURE, hashesOf, smallProject } from './projects.ts';

it('#5965.c4a8d588 a texture whose only copy is in the author\'s cache fails the build by name, and with its source there the build passes', async () => {
  const opened = await openHostWithTheEngine();
  const checkout = checkoutOf(smallProject());
  const source = join(checkout, PROJECT, TEXTURE);
  const bytes = readFileSync(source);
  importAsTheAuthor(join(checkout, PROJECT));
  rmSync(source);
  expect(hashesOf(join(checkout, PROJECT)).map((file) => file.path), 'the author\'s cache holds the texture\'s imported copy').toContainEqual(expect.stringMatching(/^\.godot\/imported\/crate\.png-.*\.ctex$/));

  const without = await build(opened, checkout);
  expect(without.verdict, without.told).toBe('FAIL');
  expectAMessage(without, 'names the texture', basename(TEXTURE));
  const refused = receiptOf(without);
  expect(refused.inputs).toEqual(projectInputs(checkout));
  expect(refused.package).toBeNull();
  expect(packagesIn(opened.home)).toEqual([]);

  writeFileSync(source, bytes);
  const restored = await build(opened, checkout);
  expect(restored.verdict, restored.told).toBe('PASS');
  expect(receiptOf(restored).inputs).toEqual(projectInputs(checkout));
}, TIMEOUT);
