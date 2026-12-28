import { writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { failureOf } from './events.mjs';

const STATES = { passed: 'passed', failed: 'failed' };

export default class {
  onInit(vitest) {
    this.report = vitest.config.outputFile;
  }

  onTestRunEnd(modules, unhandled) {
    const tests = [], lost = unhandled.map((error) => `an error outside every test: ${error?.message ?? error}`), files = [];
    for (const module of modules) {
      const file = relative(process.cwd(), module.moduleId);
      files.push(file);
      for (const part of [module, ...module.children.allSuites()]) if (part.errors().length) lost.push(`${part === module ? '' : `${part.name} in `}${file} failed outside its tests`);
      for (const suite of module.children.allSuites()) if (suite.state() === 'skipped' && ![...suite.children.allTests()].length) tests.push({ name: suite.fullName, state: 'left' });
      for (const test of module.children.allTests()) {
        const { state, errors } = test.result();
        tests.push({ name: test.fullName, state: STATES[state] ?? 'left', ...state === 'failed' ? failureOf(...errors) : {} });
      }
    }
    writeFileSync(this.report, JSON.stringify({ tests, lost, files }));
  }
}
