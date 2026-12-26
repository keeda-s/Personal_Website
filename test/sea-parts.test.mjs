// Every sea test runs in exactly one of the files that `npm run test:sky` runs side by side (sea-part.mjs). Asked of the
// files themselves, from outside: a part that has lost its import, or its place in the script, can't speak up for itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const names = (file) => {
  const env = { ...process.env, SEA_LIST: "1" };
  delete env.NODE_TEST_CONTEXT;                     // the parent runner's: a file asked for its list is not a test run
  return execFileSync(process.execPath, [file], { cwd: root, env, encoding: "utf8", timeout: 60000 }).split("\n").filter(Boolean);
};

test("every sea test runs in exactly one part, and no part is empty", () => {
  const all = names("test/sea-life.test.mjs");
  assert.ok(all.length > 0, "sea-life.test.mjs lists its tests");
  const parts = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).scripts["test:sky"].split(" ").filter((a) => a.startsWith("test/sea-life"));
  const run = parts.flatMap((file) => {
    const mine = names(file);
    assert.ok(mine.length > 0, `${file} has no tests in it`);
    return mine;
  });
  assert.deepEqual(run.sort(), all.sort(), "the parts together run each sea test once");
});
