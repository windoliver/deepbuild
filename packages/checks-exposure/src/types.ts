import type { CheckContext, CheckResult, CheckRunnerFill, CheckSpec, KindBudget } from '@deepbuild/conformance';

export type ExposureStepName = 'stranger' | 'sign-in' | 'rows' | 'served' | 'database' | 'files';
export interface ExposureStep { step: ExposureStepName; outcome: 'passed' | 'failed' | 'blocked' }

export interface Route { method: string; path: string }
export interface Account { user: string; password: string }
export interface Row { table: string; route: string; owner: string }

export interface ExposureSpec extends CheckSpec {
  kind: 'exposure'; runner: 'exposure';
  address: string;
  routes: Route[];
  public: string[];
  pages: string[];
  signIn: { path: string } | null;
  accounts: Account[];
  rows: Row[];
  postgres: { url: string; role: string } | null;
}

export interface ExposureResult extends CheckResult { steps: ExposureStep[] }

export interface ExposureFill extends CheckRunnerFill {
  kind: 'exposure';
  budget: KindBudget;
  run(spec: ExposureSpec, ctx: CheckContext): ExposureResult | Promise<ExposureResult>;
}
