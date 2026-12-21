import { sha256Hex } from '@deepbuild/contracts/runtime';
import type { WindowReading, WindowReadings } from './model.js';

export const planWindowSignature = (account: string): string => `sig:${sha256Hex(new TextEncoder().encode(`plan-window:${account}`)).slice(0, 16)}`;
export const spentWindows = (windows: WindowReadings, now: number, share: number): [string, WindowReading][] =>
  [...windows].filter(([, w]) => w.resets !== null && w.resets > now && w.used >= share).sort(([, a], [, b]) => a.resets! - b.resets!);
