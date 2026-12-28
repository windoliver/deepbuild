export function profile(bytes: Uint8Array, humanoid: unknown, plant?: string): { found: string[]; readings: Record<string, number> } | { blocked: string };
