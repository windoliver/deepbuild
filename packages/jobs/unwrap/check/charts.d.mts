export function checkCharts(
  params: Record<string, unknown>,
  input: Buffer | Uint8Array,
  outputs: { mesh: Buffer | Uint8Array; receipt: Buffer | Uint8Array },
): string[];
