type Mesh = [name: string, glb: Uint8Array, each?: boolean];
export function held(kind: string, inputs: Mesh[], outputs: Mesh[], plant?: string): { found: string[]; readings: Record<string, number> };
