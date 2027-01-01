export function frameHolds(params: Record<string, unknown>, file: Uint8Array, mesh: Uint8Array): string[];
export function meshHolds(params: Record<string, unknown>, mesh: Uint8Array, report: Uint8Array): string[];
export function lookHolds(params: Record<string, unknown>, mesh: Uint8Array, report: Uint8Array, look: Uint8Array, named: Uint8Array[]): string[];
export function shadingHolds(mesh: Uint8Array, report: Uint8Array, plant?: string): { found: string[]; readings: Record<string, number> };
