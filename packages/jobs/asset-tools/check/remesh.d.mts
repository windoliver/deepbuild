export function remeshError(params: Record<string, unknown>, source: Uint8Array, output: Uint8Array): { found: string[]; readings: Record<string, number> };
export function remeshQuads(params: Record<string, unknown>, output: Uint8Array): { found: string[]; readings: Record<string, number> };
export function texturesHeld(kind: string, name: string, output: Uint8Array): string[];
