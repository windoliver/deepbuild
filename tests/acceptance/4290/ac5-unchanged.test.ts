import { describe, expect, it } from 'vitest';
import { AC, RIGHT, convertWith, fixture3035Bytes, fixtureBytes, mustConvert, placedRows, planted, sha256 } from './helpers.ts';

const ID = AC[5];
const MERGE_BASE = {
  'arm.urdf': 'a61a8ba56a99168982baac8245570316a2e4e371e0e6629c682e0126f2d01406',
  'axes.urdf': '82ea2ffc9cfe01497e7f7c1b8d2c121b5d838cfb8052e40d712497311b89c48f',
  'gripper.urdf': 'a96bc41b83fe047981224fcf2e680ead15a21cd90ee4b0f6297ac439c14d9f40',
} as const;
const REVERSED = { file: 'reversed.urdf', joint: 'wrist' } as const;

function unchangedFailures(convert: ReturnType<typeof planted>): string[] {
  return Object.entries(MERGE_BASE).flatMap(([file, hash]) => {
    const c = mustConvert(convert, fixture3035Bytes(file));
    const rows = placedRows(c.report);
    return [
      ...(sha256(c.documentBytes) === hash ? [] : [`${file}: its document hashes ${sha256(c.documentBytes)}, not ${hash} as on the merge base`]),
      ...(Array.isArray(rows) && rows.length === 0 ? [] : [`${file}: placed is ${typeof rows === 'string' ? rows : JSON.stringify(rows)}, not []`]),
    ];
  });
}

function refusalFailures(convert: ReturnType<typeof planted>): string[] {
  const c = convertWith(convert, fixtureBytes(REVERSED.file));
  if (typeof c !== 'string') return [`${REVERSED.file}: a <limit> with lower 1 and upper 0 converts, not refused`];
  return c.startsWith('refused: ') && c.includes(REVERSED.joint) ? [] : [`${REVERSED.file}: ${c}, which doesn't name ${REVERSED.joint}`];
}

describe(`${ID} a file whose ranges all hold 0 is unchanged, and a reversed limit is refused`, () => {
  it(`${ID} a file whose every range holds 0 gives the same document hash as on the merge base, with placed: []`, () => {
    const failures = unchangedFailures(RIGHT);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it(`${ID} a <limit> with lower 1 and upper 0 is refused, naming the joint`, () => {
    expect(fixtureBytes(REVERSED.file).toString('utf8')).toContain('<limit lower="1" upper="0"');
    const failures = refusalFailures(RIGHT);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it(`${ID} (planted: writes_every_start) a converter that writes each joint's start into the document changes the hash and fails`, () => {
    const failures = unchangedFailures(planted('writes_every_start'));
    expect(failures.some((f) => f.startsWith('arm.urdf: its document hashes')), failures.join('\n')).toBe(true);
  });

  it(`${ID} (planted: swaps_reversed_limit) a converter that swaps a reversed limit's ends fails, naming the file`, () => {
    const failures = refusalFailures(planted('swaps_reversed_limit'));
    expect(failures.some((f) => f.startsWith(`${REVERSED.file}: `)), failures.join('\n')).toBe(true);
  });
});
