import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'vitest';
import { environmentProblem as suite29 } from '../29/helpers.ts';
import { environmentProblem as suite31 } from '../31/helpers.ts';
import { inconclusiveIfLoaded } from '../46/helpers.ts';
import { environmentProblem as suite315 } from '../315/helpers.ts';

export interface Machine { model: string; chip: string; memoryBytes: number }

export const MAC17_10: Machine = { model: 'Mac17,10', chip: 'Apple M5 Max', memoryBytes: 64 * 2 ** 30 };
export const UNLISTED_MAC16_5: Machine = { model: 'Mac16,5', chip: 'Apple M4 Max', memoryBytes: 128 * 2 ** 30 };

const MACOS_26_PMSET_G = [
  'System-wide power settings:',
  'Currently in use:',
  ' standby              1',
  ' Sleep On Power Button 1',
  ' hibernatefile        /var/vm/sleepimage',
  ' powernap             1',
  ' networkoversleep     0',
  ' disksleep            10',
  ' sleep                0',
  ' hibernatemode        3',
  ' ttyskeepawake        1',
  ' displaysleep         10',
  ' tcpkeepalive         1',
  ' powermode            0',
  ' womp                 1',
  '',
].join('\n');
const ON_MAINS = "Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining present: true\n";
const THERMAL_NOMINAL = 'Note: No thermal warning level has been recorded\nNote: No performance warning level has been recorded\nNote: No CPU power status has been recorded\n';

const SYSCTL = `#!/bin/sh
d=$(dirname "$0")
[ "$1" = "-n" ] && shift
for key in "$@"; do
  case "$key" in
    hw.model) cat "$d/model.txt" ;;
    machdep.cpu.brand_string) cat "$d/chip.txt" ;;
    hw.memsize) cat "$d/memsize.txt" ;;
    *) exit 1 ;;
  esac
done
`;
const PMSET = `#!/bin/sh
d=$(dirname "$0")
case "$*" in
  "-g") cat "$d/pmset-g.txt" ;;
  "-g batt"|"-g ps") cat "$d/pmset-batt.txt" ;;
  "-g therm") cat "$d/pmset-therm.txt" ;;
  *) exit 1 ;;
esac
`;
const OSASCRIPT = `#!/bin/sh
case "$*" in
  *isLowPowerModeEnabled*) echo false ;;
  *thermalState*) echo 0 ;;
  *) exit 1 ;;
esac
`;
const SW_VERS = `#!/bin/sh
case "$1" in
  -buildVersion) echo 25B78 ;;
  -productVersion) echo 26.1 ;;
  *) printf 'ProductName:\\t\\tmacOS\\nProductVersion:\\t\\t26.1\\nBuildVersion:\\t\\t25B78\\n' ;;
esac
`;

function fakeMachineBin(machine: Machine): string {
  const bin = mkdtempSync(join(tmpdir(), 'deep-3935-bin-'));
  const files: Record<string, string> = {
    'model.txt': `${machine.model}\n`,
    'chip.txt': `${machine.chip}\n`,
    'memsize.txt': `${machine.memoryBytes}\n`,
    'pmset-g.txt': MACOS_26_PMSET_G,
    'pmset-batt.txt': ON_MAINS,
    'pmset-therm.txt': THERMAL_NOMINAL,
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(bin, name), text);
  for (const [name, script] of Object.entries({ sysctl: SYSCTL, pmset: PMSET, osascript: OSASCRIPT, sw_vers: SW_VERS })) {
    writeFileSync(join(bin, name), script);
    chmodSync(join(bin, name), 0o755);
  }
  return bin;
}

function suite46(): string | null {
  let said: string | null = null;
  const ctx = { skip: (note: string) => { said = note; } } as unknown as TestContext;
  inconclusiveIfLoaded(ctx, [{ one: 0, cores: 18 }], 'a reading');
  return said;
}

export function budgetGateSkipsOn(machine: Machine): Record<string, string | null> {
  const bin = fakeMachineBin(machine);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path ?? ''}`;
  try {
    return { '29': suite29(), '31': suite31(), '46': suite46(), '315': suite315() };
  } finally {
    process.env.PATH = path;
    rmSync(bin, { recursive: true, force: true });
  }
}
