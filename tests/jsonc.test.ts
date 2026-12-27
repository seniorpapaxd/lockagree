import assert from "node:assert/strict";
import test from "node:test";
import { parseJsonc } from "../src/jsonc.js";

test("jsonc: plain json passes through", () => {
  assert.deepEqual(parseJsonc('{"a":1,"b":[2,3]}'), { a: 1, b: [2, 3] });
});

test("jsonc: line comments are dropped", () => {
  const text = `{\n  // the version\n  "v": 2,\n}`;
  assert.deepEqual(parseJsonc(text), { v: 2 });
});

test("jsonc: block comments are dropped", () => {
  const text = `{ /* header\n   spanning lines */ "a": 1 }`;
  assert.deepEqual(parseJsonc(text), { a: 1 });
});

test("jsonc: trailing commas are dropped", () => {
  assert.deepEqual(parseJsonc('{"a":[1,2,],}'), { a: [1, 2] });
});

test("jsonc: comment markers inside strings survive", () => {
  const text = '{"url": "https://x/y", "star": "a/*b*/c", "slash": "a\\\\b"}';
  assert.deepEqual(parseJsonc(text), { url: "https://x/y", star: "a/*b*/c", slash: "a\\b" });
});

test("jsonc: scoped package names survive", () => {
  assert.deepEqual(parseJsonc('{"@scope/pkg": ["@scope/pkg@1.0.0"]}'), {
    "@scope/pkg": ["@scope/pkg@1.0.0"],
  });
});
