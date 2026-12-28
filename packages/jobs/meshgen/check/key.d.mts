export type Lean = { magenta: number; green: number; blue: number };
export const KEYS: { magenta: string; green: string; blue: string };
export function leans(png: Uint8Array): Lean;
export function shares(lean: Lean): string;
export function clash(reference: Uint8Array): Lean | undefined;
