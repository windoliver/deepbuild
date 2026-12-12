import { readFileSync } from 'node:fs';

export function testHeld(): string[] {
  const file = process.env.DEEP_HUB_TEST_HELD;
  if (!file) return [];
  try { return readFileSync(file, 'utf8').split('\n').map((v) => v.trim()).filter(Boolean); } catch { return []; }
}
