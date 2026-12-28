export function checkPacked(params: Record<string, unknown>, inputs: Record<string, Buffer[]>, outputs: Record<string, Buffer>): string[];
export function checkColor(params: Record<string, unknown>, inputs: Record<string, Buffer[]>, outputs: Record<string, Buffer>): string[];
export function checkGltf(params: Record<string, unknown>, inputs: Record<string, Buffer[]>, outputs: Record<string, Buffer>): Promise<string[]>;
export function checkDecode(params: Record<string, unknown>, inputs: Record<string, Buffer[]>, outputs: Record<string, Buffer>): Promise<string[]>;
