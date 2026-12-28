export interface Mesh { name: string; positions: number[]; indices: number[]; uv0?: number[] }
export interface Hull { points: number[][]; normals: number[][]; edges: number[][] }
export interface Fracture { pieces: { name: string; hull: number[][]; [key: string]: unknown }[]; bonds: { a: string; b: string }[]; [key: string]: unknown }
export function glb(nodes: Mesh[]): Buffer;
export function readGlb(bytes: Uint8Array): Mesh[];
export function merge(parts: Mesh[]): Mesh;
export function weld(mesh: Mesh, tolerance?: number): { vertices: number[][]; tris: number[][] };
export function watertightFailures(mesh: Mesh, what: string, tolerance?: number): string[];
export function volume(mesh: Mesh): number;
export function components(mesh: Mesh, tolerance?: number): number;
export function bounds(positions: number[]): { min: number[]; max: number[]; diagonal: number };
export function surface(mesh: Mesh): (p: number[]) => number;
export function twoSidedError(output: Mesh, source: Mesh): number;
export function hull(points: number[][]): Hull;
export function overlapDepth(a: Hull, b: Hull, above?: number): number;
export function plantOverlap(fracture: Fracture, depth?: number): { fracture: Fracture; a: string; b: string };
export function earClip(profile: number[][]): number[][];
export function extrude(name: string, profile: number[][], z0: number, z1: number): Mesh;
export function box(name: string, min: number[], max: number[]): Mesh;
export function crenellated(name: string, o: { length: number; height: number; merlon: number; crenel: number; merlonHeight: number; thickness: number }): Mesh;
export function sphere(name: string, segments: number, rings: number, radius: (phi: number, theta: number) => number): Mesh;
export function bumpSphere(): Mesh;
export function chartedCube(name: string, size?: number): Mesh;
export function bowTie(name: string): Mesh;
export function sha256(bytes: string | Uint8Array): string;
