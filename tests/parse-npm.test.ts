import assert from "node:assert/strict";
import test from "node:test";
import { parseNpmLock } from "../src/parse-npm.js";

test("npm: v3 packages map, scoped and nested duplicates", () => {
  const lock = {
    lockfileVersion: 3,
    packages: {
      "": { dependencies: { a: "^1.0.0" } },
      "node_modules/a": { version: "1.2.0" },
      "node_modules/@scope/b": { version: "2.0.0" },
      "node_modules/c/node_modules/a": { version: "1.0.0" },
    },
  };
  const data = parseNpmLock(JSON.stringify(lock), "package-lock.json");
  assert.equal(data.manager, "npm");
  assert.deepEqual(data.resolved.get("a"), new Set(["1.2.0", "1.0.0"]));
  assert.deepEqual(data.resolved.get("@scope/b"), new Set(["2.0.0"]));
  assert.equal(data.resolved.has(""), false);
});

test("npm: v1 dependencies tree fallback", () => {
  const lock = {
    lockfileVersion: 1,
    dependencies: {
      a: { version: "1.2.0", requires: { b: "^2.0.0" } },
      b: { version: "2.0.0" },
      nested: {
        version: undefined,
        dependencies: { a: { version: "1.0.0" } },
      },
    },
  };
  const data = parseNpmLock(JSON.stringify(lock), "package-lock.json");
  assert.deepEqual(data.resolved.get("a"), new Set(["1.2.0", "1.0.0"]));
  assert.deepEqual(data.resolved.get("b"), new Set(["2.0.0"]));
});

test("npm: throws when neither map exists", () => {
  assert.throws(() => parseNpmLock("{}", "package-lock.json"), /no "packages"/);
});
