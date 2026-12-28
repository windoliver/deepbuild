export function coverage(glb: Uint8Array, params?: { fill?: string } & Record<string, unknown>): { found: string[]; readings: Record<string, number> } | { blocked: string };
export function seams(glb: Uint8Array, params?: Record<string, unknown>): { found: string[]; readings: Record<string, number> } | { blocked: string };
export function edit(source: Uint8Array, result: Uint8Array, params?: { region?: unknown; padding?: unknown }): { found: string[]; readings: Record<string, number> } | { blocked: string };
