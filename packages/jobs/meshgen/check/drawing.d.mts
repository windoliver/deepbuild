export function palette(frame: Uint8Array, colours: unknown): { found: string[] } | { blocked: string };
export function fringe(frames: Uint8Array[], params?: { key?: unknown } & Record<string, unknown>): { found: string[]; readings: Record<string, number> } | { blocked: string };
export function reference(frames: Uint8Array[], ref: Uint8Array, params?: Record<string, unknown>): { found: string[]; readings: Record<string, number> } | { blocked: string };
