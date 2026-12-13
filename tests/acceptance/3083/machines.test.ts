// AC1 #3083.3cf8783d: "#172's lab exported on this Mac and on Linux aarch64 at one commit, in clean homes, is
// byte-identical (#2892's criterion 7 test, two-machine leg). On the merge base it differs in the fallback still, and
// this fails"
//
// asserts: #2892's criterion 7 two-machine leg, with its helpers: the lab exported on the Linux aarch64 host
// (`DEEP_LINUX_AARCH64`, `DEEP_LINUX_AARCH64_DIR`, a checkout of this commit there) in a clean home, and on this Mac in a
// clean home, is byte-identical, every path and every byte; else the first difference is named, beside this Mac's
// fallback stills. BLOCKED off macOS arm64 or with no Linux host configured, never a pass.
// Wrong program: the merge base, whose fallback still differs by one level in 25 pixels between the two machines.
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, bundleDifference, useShow, useTemp } from '../172/helpers.ts';
import { cleanExport, linuxExport } from '../2892/helpers.ts';
import { AC, blockedOffMacArm64, describeStills, fallbackStills } from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();

describe(`${AC[1]} the lab's web bundle is byte-identical on this Mac and on Linux aarch64`, () => {
  it(`${AC[1]} the lab exported on this Mac and on Linux aarch64 at one commit, in clean homes, is byte-identical; BLOCKED off this Mac or with no Linux host configured`, () => {
    blockedOffMacArm64();
    const dir = temp();
    const linux = linuxExport(dir, 'the lab exported on Linux aarch64');
    const mac = cleanExport(shows(FULL), dir, 'deep3083m', 1);
    const diff = bundleDifference(mac.out, linux);
    const stills = describeStills(fallbackStills(mac.out, mac.receipt, 'this Mac\'s export'));
    console.log(`${AC[1]} this Mac against Linux aarch64: ${diff ?? 'byte-identical'}; this Mac's fallback stills: ${stills}`);
    expect(diff, `the Linux aarch64 bundle is byte-identical to this Mac's${diff ? `: ${diff} (this Mac's fallback stills: ${stills})` : ''}`).toBeNull();
  }, TIMEOUT);
});
