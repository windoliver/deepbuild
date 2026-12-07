import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { changedEndings, outcomes } from "./endings.mjs";

const AT_BASE = JSON.parse(readFileSync(new URL("./326-panels-at-base.json", import.meta.url), "utf8"));
const SUITE = "acceptance_326_panels";
const FAILING = "needs_you_and_session_page_share_each_log_pos";

function libtestOutputOf(endings, panicSite) {
  const lines = ["", `running ${Object.keys(endings).length} tests`];
  for (const [name, ending] of Object.entries(endings)) {
    if (ending !== "ok") lines.push(`thread 'main' (4242) panicked at ${panicSite}:`, ending.replace(/^FAILED: /, ""), "  left: 0", " right: 1");
    lines.push(`test ${name} ... ${ending === "ok" ? "ok" : "FAILED"}`);
  }
  return lines.join("\n");
}

test("the AC6 judge matches #326 tests that ended with the base's outcomes and messages at another file and line", () => {
  const output = libtestOutputOf(AT_BASE[SUITE], "tests/acceptance/326-panels-redraft-4382/panels.rs:42:9");
  assert.deepEqual(changedEndings(AT_BASE, SUITE, outcomes(output)), []);
});

test("planted: a #326 test that failed with another message fails the AC6 judge, naming the test and both messages", () => {
  const changed = { ...AT_BASE[SUITE], [FAILING]: AT_BASE[SUITE][FAILING].replace("Needs you lists 0 open asks", "Needs you lists 1 open asks") };
  const failures = changedEndings(AT_BASE, SUITE, outcomes(libtestOutputOf(changed, "tests/acceptance/326/panels/panels.rs:109:17")));
  assert.equal(failures.length, 1);
  assert.match(failures[0], new RegExp(`> ${FAILING} ended "FAILED: .*Needs you lists 1 open asks.*", not as at the merge base .*Needs you lists 0 open asks`));
});

test("planted: a #326 test that no longer runs fails the AC6 judge, naming it as not run", () => {
  const { nothing_covers_the_card, ...rest } = AT_BASE[SUITE];
  assert.equal(nothing_covers_the_card, "ok");
  const failures = changedEndings(AT_BASE, SUITE, outcomes(libtestOutputOf(rest, "tests/acceptance/326/panels/panels.rs:109:17")));
  assert.deepEqual(failures, [`#326 ${SUITE} > nothing_covers_the_card ended "not run", not as at the merge base (${AT_BASE.base}), "ok"`]);
});
