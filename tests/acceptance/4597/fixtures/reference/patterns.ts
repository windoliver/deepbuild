// gitleaks v8.30.1, MIT License, Copyright (c) 2019 Zachary Rice; see ./gitleaks-LICENSE.
import { readFileSync } from 'node:fs';

export interface Rule {
  id: string;
  regex: RegExp;
  keywords: string[];
  group: number | 'first';
  multiline: boolean;
}

export function loadRules(): Rule[] {
  const rules = JSON.parse(readFileSync(new URL('./patterns.json', import.meta.url), 'utf8')) as (Omit<Rule, 'regex'> & { regex: string })[];
  return rules.map((rule) => ({ ...rule, regex: new RegExp(rule.regex, 'dg') }));
}
