// `test` for sea-life.test.mjs, so its slow simulations can run side by side: node --test runs files at the same time,
// but the tests in one file one after another. sea-life-1 to -5 each set globalThis.SEA_PART = [part, parts] and import
// the sea tests; each then registers every parts-th one, so a new test lands in a part by itself. Unset, all register.
// test:sky says --test-concurrency because node runs one file fewer at a time than there are cores.
import { test as nodeTest } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [part, parts] = globalThis.SEA_PART || [1, 1];
let seen = 0, mine = 0;

export function test(...args) {
  if (seen++ % parts !== part - 1) return;
  mine++;
  return nodeTest(...args);
}

if (globalThis.SEA_PART) {
  // no part may be missing or doubled, or its tests would never run and nobody would notice
  const sky = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).scripts["test:sky"].split(" ");
  for (let n = 1; n <= parts; n++) {
    assert.ok(sky.includes(`test/sea-life-${n}.test.mjs`), `npm run test:sky runs part ${n} of the sea tests`);
    assert.ok(readFileSync(new URL(`sea-life-${n}.test.mjs`, import.meta.url), "utf8").includes(`globalThis.SEA_PART = [${n}, ${parts}];`), `sea-life-${n}.test.mjs is part ${n} of ${parts}`);
  }
  process.once("exit", () => {
    if (mine) return;
    console.error(`part ${part} of ${parts} of the sea tests has no tests in it`);
    process.exitCode = 1;
  });
}
