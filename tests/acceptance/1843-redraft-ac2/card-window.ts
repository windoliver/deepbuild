import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blocked, sha256, t26 } from '../1462/helpers.ts';

export type Box = [number, number, number, number];
export interface CardOption { id: string; frame: Box }
export interface CardReading { window: Box; active: boolean; value: string | null; card: Box; options: CardOption[] }
export interface Click { window: number; active: boolean }
export interface ShrinkClick extends Click { resize_ms: number; down_after_ms: number; frame: Box }

const SUITE = fileURLToPath(new URL('./', import.meta.url));
const BIN = join(tmpdir(), `dd1843r-bin-${userInfo().uid}`);
let compiled: Promise<string> | undefined;

function probeBinary(): Promise<string> {
  if (process.platform !== 'darwin') blocked(`the real window draws on macOS only; this is ${process.platform}`);
  compiled ??= (async () => {
    mkdirSync(BIN, { recursive: true });
    const source = join(SUITE, 'probe.swift');
    const out = join(BIN, `probe-${sha256(readFileSync(source)).slice(0, 12)}`);
    if (!existsSync(out)) {
      const r = await t26.run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out], { timeoutMs: 300_000 });
      if (r.code !== 0) blocked(`probe.swift didn't compile: ${r.stderr.slice(-400)}`);
    }
    const access = JSON.parse((await t26.run(out, ['access'])).stdout) as { ax: boolean; locked: boolean };
    if (!access.ax) blocked('this process has no Accessibility permission, so nothing can size the real window, read its card or post a click to it');
    if (access.locked) blocked('the screen is locked, so the real window draws nothing and takes no click; run with the screen awake and unlocked');
    return out;
  })();
  return compiled;
}

async function probe<T>(...args: string[]): Promise<T> {
  const r = await t26.run(await probeBinary(), args, { timeoutMs: 60_000 });
  if (r.code !== 0) blocked(`probe ${args[0]} failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as T;
}

export const readCard = (pid: number): Promise<CardReading | null> => probe<CardReading | null>('card', String(pid));
export const placeWindow = (pid: number, at: Box): Promise<Box> => probe<Box>('frame', String(pid), ...at.map((v) => String(Math.round(v))));
export const shrinkAndClick = (pid: number, width: number, height: number, point: [number, number]): Promise<ShrinkClick> =>
  probe<ShrinkClick>('shrink-click', String(pid), String(width), String(height), ...point.map((v) => String(Math.round(v))));
export const clickAt = (pid: number, point: [number, number]): Promise<Click> => probe<Click>('click', String(pid), ...point.map((v) => String(Math.round(v))));

export const sized = (frame: readonly number[], width: number, height: number): boolean => Math.abs(frame[2]! - width) < 1 && Math.abs(frame[3]! - height) < 1;
export const within = (inner: Box, outer: Box, slack = 1): boolean =>
  inner[0] >= outer[0] - slack && inner[1] >= outer[1] - slack && inner[0] + inner[2] <= outer[0] + outer[2] + slack && inner[1] + inner[3] <= outer[1] + outer[3] + slack;
export const holds = (box: Box, point: [number, number]): boolean => point[0] >= box[0] && point[1] >= box[1] && point[0] < box[0] + box[2] && point[1] < box[1] + box[3];
export const fmt = (box: readonly number[]): string => `[${box.map((v) => Math.round(v)).join(', ')}]`;

export function partsOutside(r: CardReading): string[] {
  const parts: [string, Box][] = [['question-card', r.card], ...r.options.map((o): [string, Box] => [o.id, o.frame])];
  return parts.filter(([, box]) => box[2] > 0 && box[3] > 0 && !within(box, r.window)).map(([name, box]) => `${name} at ${fmt(box)}`);
}

export function pointOn(box: Box, inside: Box, margin = 3): [number, number] | null {
  const left = Math.max(box[0], inside[0]) + margin;
  const top = Math.max(box[1], inside[1]) + margin;
  const right = Math.min(box[0] + box[2], inside[0] + inside[2]) - margin;
  const bottom = Math.min(box[1] + box[3], inside[1] + inside[3]) - margin;
  if (right <= left || bottom <= top) return null;
  return [left + Math.min(12, (right - left) / 2), (top + bottom) / 2];
}

export function optionPoint(r: CardReading, inside: Box): { id: string; point: [number, number] } | null {
  for (const option of r.options) {
    const point = pointOn(option.frame, inside);
    if (point) return { id: option.id, point };
  }
  return null;
}
