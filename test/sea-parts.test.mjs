// Every sea test runs in exactly one of the files that `npm run test:sky` runs side by side (sea-part.mjs). Asked of the
// files themselves, from outside: a part that has lost its import, or its place in the script, can't speak up for itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = fileURLToPath(new URL("..", import.meta.url));
const files = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).scripts["test:sky"].split(" ").filter((a) => a.startsWith("test/sea-life"));
const asked = (list) => {
  const env = { ...process.env, SEA_LIST: list };
  delete env.NODE_TEST_CONTEXT;                     // the parent runner's: what is started here is not part of its run
  if (list === undefined) delete env.SEA_LIST;
  return { cwd: root, env, encoding: "utf8", timeout: 60000 };
};
const names = (file) => execFileSync(process.execPath, [file], asked("1")).split("\n").filter(Boolean);

test("every sea test runs in exactly one part, and no part is empty", () => {
  const all = names("test/sea-life.test.mjs");
  assert.ok(all.length > 0, "sea-life.test.mjs lists its tests");
  const run = files.flatMap((file) => {
    const mine = names(file);
    assert.ok(mine.length > 0, `${file} has no tests in it`);
    return mine;
  });
  assert.deepEqual(run.sort(), all.sort(), "the parts together run each sea test once");
});

// A part that only prints its names still counts as passed, so a list nobody asked for would be a green run without a test.
// One quick sea test stands for all: they are registered in the same place.
test("under node --test a part runs its tests, whatever SEA_LIST says", async () => {
  const quick = "the sea floor is the same in JavaScript and in the shader's formula";
  const part = files.find((file) => names(file).includes(quick));
  assert.ok(part, `no part has the test "${quick}"`);
  await Promise.all([undefined, "0", "1"].map(async (list) => {
    const { stdout } = await promisify(execFile)(process.execPath, ["--test", "--test-reporter=tap", `--test-name-pattern=${quick}`, part], asked(list));
    assert.ok(stdout.split("\n").some((line) => /^ok \d+ - /.test(line) && line.endsWith(quick)), `SEA_LIST=${list}: ${part} did not run its test\n${stdout}`);
  }));
});
