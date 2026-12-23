interface Trial { at: number[]; readings: (number | null)[]; loss: number; met: boolean }
interface Given { params: { min: number; max: number }[]; targets: { value: number; tolerance: number; weight: number }[]; bakes: number; seed: number }
export declare function search(given: Given, start: number[]): Generator<number[][], { best: Trial; bakes: number; quiet: number[]; pinned: number[]; stop: 'met' | 'budget' | 'bounds' }, (number | null)[][]>;
