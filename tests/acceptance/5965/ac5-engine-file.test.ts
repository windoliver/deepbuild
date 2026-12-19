import { closeSync, openSync, readSync, writeSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ownZip, pinnedEngine, placeEngine } from './engine.ts';
import { TIMEOUT, build, checkoutOf, expectAMessage, openHost, openedOnce, packagesIn, useTempHome, type Built, type Opened } from './helpers.ts';
import { smallProject } from './projects.ts';

const FIRST_ENTRY_TIME = 10;
function changeOneByteTheZipStillOpensWith(file: string): void {
  const fd = openSync(file, 'r+');
  const byte = Buffer.alloc(1);
  readSync(fd, byte, 0, 1, FIRST_ENTRY_TIME);
  writeSync(fd, Buffer.from([byte[0]! ^ 1]), 0, 1, FIRST_ENTRY_TIME);
  closeSync(fd);
}

function expectBlockedOnTheEngine(opened: Opened, built: Built): void {
  expect(built.verdict, built.told).toBe('BLOCKED');
  expectAMessage(built, 'names the file and the pinned SHA-256', pinnedEngine().path, pinnedEngine().sha256);
  expect([built.imports, built.exports], 'the engine\'s import and export starts').toEqual([0, 0]);
  expect(packagesIn(opened.home)).toEqual([]);
}

const host = openedOnce(async () => {
  ownZip();
  return openHost(useTempHome());
});

it('#5965.0d4b49d3 with no engine file in the fetched folder the check is BLOCKED, naming the file and its SHA-256, and no step runs', async () => {
  const opened = await host();
  expectBlockedOnTheEngine(opened, await build(opened, checkoutOf(smallProject())));
}, TIMEOUT);

it('#5965.0d4b49d3 with an engine file one byte off the pin the check is BLOCKED, naming the file and its SHA-256, and no step runs', async () => {
  const opened = await host();
  changeOneByteTheZipStillOpensWith(placeEngine(opened.home));
  expectBlockedOnTheEngine(opened, await build(opened, checkoutOf(smallProject())));
}, TIMEOUT);
