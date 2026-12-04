
import { createHash } from 'node:crypto';

// ---- i896v visual check (not part of the suite; placed in the run's clone only) ----
export interface RevisionsShown { home: string; evidence: string; replies: JsonObject[]; drawn: JsonValue[] }
export async function showRevisions(files: string[], assets: Buffer[] = [], extra: string[] = []): Promise<RevisionsShown> {
  if (!existsSync(join(REPO, 'target', 'debug', 'deep-show'))) throw Error('BLOCKED: target/debug/deep-show is not built');
  const tmp = tempDir();
  const home = join(tmp, 'h');
  mkdirSync(home);
  const world = join(tmp, 'world.json');
  writeFileSync(world, `${JSON.stringify({ panels: { main: { rect: PANEL } }, docs: { [DOC]: { panel: 'main' } } })}\n`);
  const hub = await startHub(home, world);
  try {
    for (const bytes of assets) {
      const sha = createHash('sha256').update(bytes).digest('hex');
      mkdirSync(join(rootOf(home), 'evidence', sha.slice(0, 2)), { recursive: true });
      writeFileSync(join(rootOf(home), 'evidence', sha.slice(0, 2), sha.slice(2)), bytes);
    }
    const replies: JsonObject[] = [];
    const drawn: JsonValue[] = [];
    for (const file of files) {
      let reply: JsonObject | undefined;
      let said = '';
      for (let attempt = 0; attempt < 5 && (reply === undefined || /not ready/i.test(short(reply))); attempt++) {
        if (attempt > 0) await sleep(2000);
        const ran = await run(NODE, [CLI, 'show', '--doc', DOC, '--document', file, '--json', ...extra], childEnv(home), 300_000);
        const last = ran.stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
        said = `exit ${ran.code}; stdout: ${ran.stdout.slice(0, 400)}; stderr: ${ran.stderr.slice(0, 800)}`;
        try { reply = last === undefined ? undefined : (JSON.parse(last) as JsonObject); } catch { reply = undefined; }
      }
      if (reply === undefined) throw Error(`BLOCKED: deep show of ${file} printed no JSON reply (${said}); the hub said: ${hub.output().slice(-800)}`);
      replies.push(reply);
      const taken = await callAsApp(hub, 'canvas.drawn', {});
      drawn.push(...(Array.isArray(taken['presented']) ? taken['presented'] : []));
    }
    return { home, evidence: join(rootOf(home), 'evidence'), replies, drawn };
  } finally {
    await stopHub(hub);
  }
}
export function runWindow(bin: string, home: string, scenario: JsonObject, timeoutMs: number): JsonObject {
  const ran = runCanvas(bin, home, scenario, timeoutMs);
  if (ran.kind !== 'report') throw Error(`deep-app --canvas ended without a report: ${JSON.stringify(ran).slice(0, 1500)}`);
  return JSON.parse(ran.line) as JsonObject;
}
export const cleanupAll = cleanup;
export const FIXTURE_3D = FIXTURE;
