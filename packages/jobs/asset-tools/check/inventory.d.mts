export function pointers(doc: unknown): string[];
export function inventory(file: Buffer | Uint8Array, report: Buffer | Uint8Array): { found: string[]; readings: { pointers: number; rows: number } };
