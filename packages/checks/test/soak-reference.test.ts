import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';

type ReferenceMac = { name: string; model: string; chip: string; memoryBytes: number; cores: number };
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const { references } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { references: ReferenceMac[] };

const machine: Record<string, string> = {};
vi.mock('node:child_process', async (actual) => ({
  ...(await actual<typeof import('node:child_process')>()),
  spawnSync: (command: string, args: string[]) => ({ stdout: command === 'sysctl' ? `${machine[args[1] ?? ''] ?? ''}\n` : '' }),
}));
const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
afterEach(() => {
  Object.defineProperty(process, 'platform', platform);
  vi.resetModules();
});

async function onMac(model: string, memoryBytes: number, cores: number): Promise<boolean> {
  Object.assign(machine, { 'hw.model': model, 'hw.memsize': String(memoryBytes), 'hw.ncpu': String(cores) });
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  const { onReferenceMac } = await import('../playtest/soak.ts');
  return onReferenceMac();
}

for (const mac of references) {
  it(`counts a soak's step limit on the ${mac.name}`, async () => {
    expect(await onMac(mac.model, mac.memoryBytes, mac.cores)).toBe(true);
  });
}

it("doesn't count it on another Mac", async () => {
  expect(await onMac('Mac14,2', 16 * 2 ** 30, 8)).toBe(false);
});

it("doesn't count it on a reference Mac's model with other memory", async () => {
  expect(await onMac('Mac18,1', 16 * 2 ** 30, 12)).toBe(false);
});
