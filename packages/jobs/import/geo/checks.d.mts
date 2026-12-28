export const GEO_CHECKS: string[];
export function geoCheck(name: string): (spec: unknown) => Promise<{ outcome: 'passed' | 'failed'; testsRun: number; evidence: never[]; read: never[]; mask: null; failures: { test: string; file: string; line: number; stack: null; assertion: true; message: string }[] }>;
