import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { control, freshHome, preloadOf, startHub } from './hub.mjs';

const UNREADABLE = { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_LOGS_EXPORTER: 'otlp', OTEL_EXPORTER_OTLP_PROTOCOL: 'grpc', OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4317' };
const READ_MS = 180_000;
const homes = [];
after(() => { for (const at of homes) at.remove(); });

async function healthDoctorItems(wrong) {
  const at = freshHome(UNREADABLE);
  homes.push(at);
  const preloads = wrong ? [preloadOf(at, 'wrong', wrong(at))] : [];
  const hub = await startHub(at, preloads);
  try {
    const until = Date.now() + READ_MS;
    for (;;) {
      const health = await control(hub, 'hub.health');
      if (Array.isArray(health?.doctor) && health.doctor.length) return { items: health.doctor, at };
      if (Date.now() > until) throw Error(`BLOCKED: hub.health listed no doctor items within ${READ_MS} ms: ${JSON.stringify(health?.doctor)}`);
      await new Promise((done) => setTimeout(done, 1_000));
    }
  } finally {
    await hub.stop();
  }
}

const listsTelemetry = (items) => {
  const item = items.find((i) => i.item === 'otlp.telemetry');
  assert.deepEqual(item && { agent: item.agent, level: item.level, code: item.code, namesProtocol: item.evidence.includes('OTEL_EXPORTER_OTLP_PROTOCOL=grpc') },
    { agent: 'claude-code', level: 'fail', code: 'telemetry_unreadable', namesProtocol: true },
    `AC2: the installed hub's health lists the telemetry doctor's failing item for Claude Code exporting grpc to 127.0.0.1:4317; it listed ${JSON.stringify(items.map((i) => [i.item, i.level, i.code]))}`);
};

test('AC2 the installed hub\'s health lists the telemetry doctor\'s item: Claude Code exporting grpc to another port reads failed, naming the protocol', { timeout: 600_000 }, async () => {
  listsTelemetry((await healthDoctorItems()).items);
});

test('AC2 twin: a hub whose telemetry doctor yields no item fails the health check', { timeout: 600_000 }, async () => {
  const { items, at } = await healthDoctorItems((home) => {
    const marker = join(home.tmp, 'planted');
    return `import { registerHooks } from 'node:module';\nimport { writeFileSync } from 'node:fs';\nregisterHooks({ load(url, context, next) { const out = next(url, context); if (!url.endsWith('/packages/otlp/dist/doctor.js')) return out; const text = String(out.source); const planted = text.replace('export async function doctor(env, ask) {', 'export async function doctor(env, ask) { return [];'); if (planted !== text) writeFileSync(${JSON.stringify(marker)}, url); return { ...out, source: planted }; } });\n`;
  });
  assert.ok(existsSync(join(at.tmp, 'planted')), 'BLOCKED: the wrong telemetry doctor was never laid over packages/otlp/dist/doctor.js');
  assert.throws(() => listsTelemetry(items), /AC2: the installed hub's health lists the telemetry doctor's failing item/);
});
