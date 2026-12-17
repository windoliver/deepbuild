export function paletteOf(palette: unknown, palettes?: Uint8Array[], options?: { draw?: boolean }): string[];
export function gridHolds(assets: { name: string; bytes: Buffer; frame?: number }[], palette: unknown, cell: number | [number, number], palettes?: Uint8Array[]): string[];
export function coverageHolds(index: unknown, rules: unknown, pairs: string[][]): string[];
export function framesHold(sprite: Uint8Array, palette: unknown, options?: { drift?: number; sway?: number; ground?: 'all' | 'none' | number[]; loop?: boolean; palettes?: Uint8Array[]; blink_max?: number }): string[];
export function castHolds(sprites: Record<string, Uint8Array>, options: { reference: string; heights?: Record<string, number | [number, number]>; tolerance?: number }): { failures: string[]; cast: Record<string, { height: number; feet: [number, number]; anchor: [number, number] }>; picture?: Uint8Array };
export function paddingHolds(atlas: Uint8Array, index: unknown, options: { cell: unknown; padding?: unknown; size: unknown }): string[];
export function edgesHold(bases: Record<string, Buffer>, tiles: Record<string, Uint8Array>, rows: unknown): string[];
export interface Seams { failures: string[]; notices: string[]; readings: Record<string, number>; evidence: Record<string, Buffer> }
export type Tile = Uint8Array | { width: number; height: number; data: Uint8Array };
export function seamsHold(tiles: Record<string, Tile>, options: { bases?: string[]; wrap?: unknown; pairs?: string[][]; rules?: unknown }): Seams;
export function atlasTiles(atlas: Uint8Array, index: Record<string, number>, options: { cell: [number, number]; padding?: number }): Record<string, Tile>;
