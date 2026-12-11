export function paletteOf(palette: unknown): string[];
export function gridHolds(assets: { name: string; bytes: Buffer; frame?: number }[], palette: unknown, cell: number): string[];
export function coverageHolds(index: unknown, rules: unknown, pairs: string[][]): string[];
export function framesHold(sprite: Uint8Array, palette: unknown, options?: { drift?: number; loop?: boolean }): string[];
export function paddingHolds(atlas: Uint8Array, index: unknown, options: { cell: unknown; padding?: unknown; size: unknown }): string[];
export function edgesHold(bases: Record<string, Buffer>, tiles: Record<string, Uint8Array>, rows: unknown): string[];
