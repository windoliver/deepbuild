export interface Action {
  check: (input: unknown) => { ok: true } | { ok: false; path: string; code: string };
  declares: 'read' | 'change' | 'send';
  input: Record<string, unknown>;
  output: Record<string, unknown> | undefined;
  changes: string[];
  reads: string[];
  leftOut: string | null;
}
