import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readDeclaredMany } from "../src/packagejson.js";
import { compareVersions, isPlatformSpecific, versionSet } from "../src/types.js";

test("declared: union of several package.json files, first file wins on clashes", () => {
  const dir = mkdtempSync(join(tmpdir(), "lockagree-declared-"));
  writeFileSync(
    join(dir, "root.json"),
    JSON.stringify({ dependencies: { a: "^1.0.0", shared: "^2.0.0" } }),
  );
  writeFileSync(
    join(dir, "app.json"),
    JSON.stringify({ dependencies: { b: "^3.0.0", shared: "^9.0.0" } }),
  );
  const many = readDeclaredMany([join(dir, "root.json"), join(dir, "app.json")]);
  assert.equal(many.files.length, 2);
  assert.deepEqual([...many.names.keys()].sort(), ["a", "b", "shared"]);
  // the root's range is kept for display when both files declare the name
  assert.equal(many.names.get("shared"), "^2.0.0");
});

test("declared: a file with no dependency groups is an error", () => {
  const dir = mkdtempSync(join(tmpdir(), "lockagree-declared-empty-"));
  const empty = join(dir, "empty.json");
  writeFileSync(empty, JSON.stringify({ name: "x" }));
  assert.throws(() => readDeclaredMany([empty]), /no dependencies/);
});

test("versions: ascending semver-ish ordering", () => {
  assert.equal(compareVersions("1.2.10", "1.2.9") > 0, true);
  assert.equal(compareVersions("1.0.0", "1.0.0-beta") > 0, true);
  assert.equal(compareVersions("2.0.0", "10.0.0") < 0, true);
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
});

test("versions: versionSet dedups and sorts", () => {
  assert.equal(versionSet(["1.0.0", "2.0.0", "1.0.0"]), "1.0.0, 2.0.0");
});

test("platform detection: scoped native packages and platform suffixes", () => {
  assert.equal(isPlatformSpecific("@esbuild/linux-x64"), true);
  assert.equal(isPlatformSpecific("@rollup/rollup-darwin-arm64"), true);
  assert.equal(isPlatformSpecific("swc-plugin-x"), false);
  assert.equal(isPlatformSpecific("somepkg-linux-x64-gnu"), true);
  assert.equal(isPlatformSpecific("typescript"), false);
  assert.equal(isPlatformSpecific("left-pad"), false);
});
