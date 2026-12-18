export function checkLevels(params: Record<string, unknown>, input: Buffer, outputs: Record<string, Buffer>): string[];
export function checkFrames(params: Record<string, unknown>, outputs: Record<string, Buffer>): string[];
export function checkCompressed(params: Record<string, unknown>, input: Buffer, outputs: Record<string, Buffer>): string[];
export function texturesHeld(kind: string, name: string, output: Uint8Array): string[];
