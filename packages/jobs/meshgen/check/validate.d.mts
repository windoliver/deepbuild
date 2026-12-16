export function validate(glb: Uint8Array): Promise<{ found: string[]; readings: Record<string, number> } | { blocked: string }>;
