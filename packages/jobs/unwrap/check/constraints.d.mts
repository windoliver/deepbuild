export function refusals(params: Record<string, unknown>, input: Buffer | Uint8Array): string[];
export function constraintErrors(
  params: Record<string, unknown>,
  input: Buffer | Uint8Array,
  outputs: { mesh: Buffer | Uint8Array },
): { found: string[]; readings?: Record<string, number> };
