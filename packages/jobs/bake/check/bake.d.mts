interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, unknown>; inputs?: Record<string, string | string[]> } }
export declare const CHECKS: Record<string, (spec: Spec) => string[]>;
