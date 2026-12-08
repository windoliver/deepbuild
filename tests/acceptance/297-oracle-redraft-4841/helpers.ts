import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, drawnBy } from '../297-oracle/helpers.ts';

export * from '../297-oracle/helpers.ts';

export function cleanLookFaceFile(role: string): string {
  const clean = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as { fonts?: Record<string, { file?: string }> };
  const file = clean.fonts?.[role]?.file;
  if (!file) throw Error(`the clean look names no ${role} font file at fonts.${role}.file`);
  return file;
}

export function drawnByCleanLook(role: string): Set<number> {
  return drawnBy(cleanLookFaceFile(role));
}
