export function importHolds(file: Uint8Array, report: Uint8Array, log: Uint8Array, expect?: { dropped?: number }): string[];
export function convertHolds(params: Record<string, unknown>, inputs: { file: Uint8Array; side: Uint8Array[]; onto?: Uint8Array[]; library?: Uint8Array[] }, outputs: Record<string, Uint8Array>): string[];
export function videoHolds(params: Record<string, unknown>, video: Uint8Array): string[];
export function occlusionHolds(params: Record<string, unknown>, png: Uint8Array): string[];
export function sideHolds(params: Record<string, unknown>, inputs: { file: Uint8Array; side: Uint8Array[] }): string[];
export function unitsHold(params: Record<string, unknown>, outputs: Record<string, Uint8Array>): string[];
export function contentsHold(params: Record<string, unknown>, inputs: { file: Uint8Array; side: Uint8Array[] }, outputs: Record<string, Uint8Array>): string[];
