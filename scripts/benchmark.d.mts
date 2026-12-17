export interface Fingerprint {
  model: string | null;
  chip: string | null;
  memoryBytes: number | null;
  power: 'ac' | 'battery' | null;
  lowPowerMode: boolean | null;
  thermalState: 'nominal' | 'fair' | 'serious' | 'critical' | null;
  macosBuild: string | null;
}

export interface IdleMark {
  at: number;
  ticks: { busy: number; all: number }[] | null;
}

export interface LimitResult {
  status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED';
  limit: number;
  runs: unknown;
  margin?: number;
  reason?: string;
  others?: unknown[];
}

export interface Budget {
  id: string;
  margin: number;
  limits: Record<string, number | undefined>;
  initialReason?: string;
}

export declare function fingerprint(): Fingerprint;
export declare const idleMark: () => IdleMark;
export declare function idleSince(mark: IdleMark): number | null;
export declare function judgeMachine(fingerprint?: unknown): { status: 'PASS' | 'INCONCLUSIVE'; machine: unknown; reason?: string };
export declare function judgeLimit(input: {
  limit: number;
  runs: number[];
  fingerprint: unknown;
  idle?: (number | null)[];
  loads?: { start: number; end: number }[];
  others?: unknown[];
  main?: number[];
}): LimitResult;
export declare function compare(
  budget: Budget,
  current: Record<string, number>,
  base: Record<string, number> | null | undefined,
  keys?: string[],
): { status: 'PASS' | 'INITIAL'; reason?: string };
