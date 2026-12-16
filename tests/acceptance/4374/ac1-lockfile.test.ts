import { describe, expect, it } from 'vitest';
import { AC, BASE, DROPPED, lockAdding, lockFindings, lockWithout, readAtBase, readNow } from './helpers.ts';

describe(`${AC[1]} Cargo.lock loses tungstenite and the four packages only it pulled, and gains none`, () => {
  it(`${AC[1]} Cargo.lock holds none of ${DROPPED.join(', ')}, no package depends on them, and it holds 693 packages, the base's 698 less exactly those five, with no package added`, () => {
    const findings = lockFindings(readAtBase('Cargo.lock'), readNow('Cargo.lock'));
    expect(findings, `Cargo.lock against ${BASE}'s:\n  ${findings.join('\n  ')}`).toEqual([]);
  });

  it(`${AC[1]} (planted) the base's own lockfile, and one that drops the five but adds the package planted-frame-codec, are each caught; the base less the five alone passes`, () => {
    const base = readAtBase('Cargo.lock');
    const kept = lockFindings(base, base);
    expect(kept.some((f) => /still holds tungstenite /.test(f)) && kept.some((f) => /holds 698 packages, not 693/.test(f)), `the base's lockfile is caught:\n  ${kept.join('\n  ')}`).toBe(true);
    const added = lockFindings(base, lockAdding(lockWithout(base, DROPPED), 'planted-frame-codec', '0.1.0'));
    expect(added.some((f) => /adds planted-frame-codec 0\.1\.0/.test(f)), `a lockfile that adds a package is caught:\n  ${added.join('\n  ')}`).toBe(true);
    expect(lockFindings(base, lockWithout(base, DROPPED)), 'the base lockfile less the five packages').toEqual([]);
  });
});
