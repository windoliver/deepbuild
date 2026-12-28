export interface Body { name: string; solid: boolean; vertices: number[][] }
export interface Read { metres: number; up: 'y' | 'z'; bodies: Body[] }
export function readStep(text: string): Read;
export function readOcc(text: string): Read;
export function readUsd(text: string): Read;
