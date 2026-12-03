export interface Image { width: number; height: number; data: Uint8Array }
export function decodePng(bytes: Uint8Array): Image;
export function encodePng(image: Image): Buffer;
export function tilesASide(views: number): number;
export function captureOf(view: number, views: number, captures: number): number;
export function reuseCaptures(image: Image, views: number, captures: number): Image;
