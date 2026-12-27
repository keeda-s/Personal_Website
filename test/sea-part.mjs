// `test` for sea-life.test.mjs, so its slow simulations can run side by side: node --test runs files at the same time,
// but the tests in one file one after another. sea-life-1 to -5 each set globalThis.SEA_PART = [part, parts] and import
// the sea tests; each then registers every parts-th one, so a new test lands in a part by itself. Unset, all register.
// test:sky says --test-concurrency because node runs one file fewer at a time than there are cores.
// With SEA_LIST=1 a file started by plain node only prints the names of the tests it would run: sea-parts.test.mjs reads
// them. Any other value, or any value under node --test (which sets NODE_TEST_CONTEXT), runs them: a list looks like a pass.
// With --test-isolation=none node doesn't set NODE_TEST_CONTEXT, so there SEA_LIST=1 still only lists.
import { test as nodeTest } from "node:test";

const [part, parts] = globalThis.SEA_PART || [1, 1];
let seen = 0;

export function test(name, ...rest) {
  if (seen++ % parts !== part - 1) return;
  if (process.env.SEA_LIST === "1" && !process.env.NODE_TEST_CONTEXT) return console.log(name);
  return nodeTest(name, ...rest);
}
