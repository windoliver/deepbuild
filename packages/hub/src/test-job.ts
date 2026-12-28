import { readFileSync } from 'node:fs';

export function testJob(file: string, jobs: Map<string, unknown>, timers: NodeJS.Timeout[], run: (name: string, job: () => Promise<unknown>) => Promise<void>): void {
  jobs.set('test', null);
  let taken = 0;
  timers.push(setInterval(() => {
    const lines = readFileSync(file, 'utf8').split('\n').slice(0, -1);
    for (const line of lines.slice(taken)) void run('test', async () => { if (line === 'fail') throw Error('the test job failed'); });
    taken = lines.length;
  }, 200));
}
