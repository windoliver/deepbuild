import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { changedEndings, outcomes } from "./endings.mjs";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const HERE = fileURLToPath(new URL(".", import.meta.url));
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, "target");
const APP = join(TARGET, "debug", "deep-app");
const MAPS = { DRAWN: /8deep_app6canvas5DRAWN/, PLACED: /8deep_app6canvas6PLACED/ };
const SUITES = ["acceptance_326_panels", "acceptance_326_panels_redraft"];

function cargoInOneStream(args) {
  const dir = mkdtempSync(join(tmpdir(), "da2661-cargo-"));
  const fd = openSync(join(dir, "out"), "w");
  try {
    const r = spawnSync("cargo", args, { cwd: REPO, stdio: ["ignore", fd, fd], timeout: 7_200_000 });
    return { status: r.status, output: readFileSync(join(dir, "out"), "utf8") };
  } finally {
    closeSync(fd);
    rmSync(dir, { recursive: true, force: true });
  }
}
const firstErrors = (output) => output.split("\n").filter((l) => /^error|panicked|failed/.test(l)).slice(0, 12).join("\n");

test("#2661 AC6 the shipping app holds neither canvas map, and the replica still reads every item #326 suites read", { timeout: 7_200_000 }, () => {
  if (process.platform !== "darwin") assert.fail("INCONCLUSIVE: the app ships on macOS; this reads its Mach-O symbols");
  const failures = [];

  const built = cargoInOneStream(["build", "--locked", "-p", "deep-app", "--bin", "deep-app"]);
  if (built.status !== 0 || !existsSync(APP)) assert.fail(`BLOCKED: the shipping app can not be built: ${firstErrors(built.output)}`);
  const nm = spawnSync("nm", ["-j", APP], { encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 });
  if (nm.status !== 0) assert.fail(`BLOCKED: nm can not read ${APP}: ${nm.stderr}`);
  const symbols = nm.stdout.split("\n");
  if (!symbols.some((s) => /8deep_app6canvas/.test(s))) assert.fail(`BLOCKED: ${APP} names no deep_app::canvas symbol; is it a debug build with its symbols?`);
  for (const [name, pattern] of Object.entries(MAPS)) {
    const held = symbols.filter((s) => pattern.test(s));
    if (held.length) failures.push(`the shipping app build holds the thread-local map deep_app::canvas::${name}: ${held.length} symbols, ${held.slice(0, 3).join(", ")}`);
  }

  const atBase = JSON.parse(readFileSync(join(HERE, "326-panels-at-base.json"), "utf8"));
  for (const suite of SUITES) {
    const ran = cargoInOneStream(["test", "--locked", "-p", "deep-replica", "--test", suite, "--no-fail-fast"]);
    const ended = outcomes(ran.output);
    if (!Object.keys(ended).length) assert.fail(`BLOCKED: #326 ${suite} ran no test (exit ${ran.status}): ${firstErrors(ran.output)}`);
    failures.push(...changedEndings(atBase, suite, ended));
    const missing = ran.output.split("\n").filter((l) => /drew no session-readout item|readout is not a count/.test(l));
    if (missing.length) failures.push(`#326 ${suite}: a frame the replica drew has no item it read at the merge base: ${missing.slice(0, 3).join("; ")}`);
  }

  assert.deepEqual(failures, [], `FAIL: ${failures.join("; ")}`);
});
