import assert from "node:assert/strict";
import test from "node:test";
import { compareLocks } from "../src/compare.js";
import type { LockData } from "../src/types.js";

function lock(manager: string, entries: Record<string, string[]>): LockData {
  return {
    manager,
    file: `${manager}.lock`,
    resolved: new Map(Object.entries(entries).map(([name, versions]) => [name, new Set(versions)])),
  };
}

const DECLARED = new Map([
  ["a", "^1.0.0"],
  ["b", "^2.0.0"],
]);

test("compare: agreeing lockfiles pass", () => {
  const npm = lock("npm", { a: ["1.2.0"], b: ["2.0.0"], shared: ["1.0.0"] });
  const bun = lock("bun", { a: ["1.2.0"], b: ["2.0.0"], shared: ["1.0.0"] });
  const report = compareLocks([npm, bun], DECLARED, {
    ignore: new Set(),
    declaredFiles: ["package.json"],
    transitiveAsError: false,
    reportPlatform: false,
  });
  assert.equal(report.ok, true);
  assert.equal(report.exitCode, 0);
  assert.deepEqual(report.problems, []);
});

test("compare: declared dependency resolving to different versions is an error", () => {
  const npm = lock("npm", { a: ["1.2.0"], b: ["2.0.0"] });
  const bun = lock("bun", { a: ["1.1.0"], b: ["2.0.0"] });
  const report = compareLocks([npm, bun], DECLARED, {
    ignore: new Set(),
    declaredFiles: ["package.json"],
    transitiveAsError: false,
    reportPlatform: false,
  });
  assert.equal(report.ok, false);
  assert.equal(report.exitCode, 1);
  assert.equal(report.problems.length, 1);
  assert.equal(report.problems[0]!.kind, "mismatch");
  assert.match(report.problems[0]!.name, /^a \(declared/);
  assert.equal(report.problems[0]!.byManager["npm"], "1.2.0");
  assert.equal(report.problems[0]!.byManager["bun"], "1.1.0");
});

test("compare: declared dependency missing from one lockfile is an error", () => {
  const npm = lock("npm", { a: ["1.2.0"], b: ["2.0.0"] });
  const bun = lock("bun", { b: ["2.0.0"] });
  const report = compareLocks([npm, bun], DECLARED, {
    ignore: new Set(),
    declaredFiles: ["package.json"],
    transitiveAsError: false,
    reportPlatform: false,
  });
  assert.equal(report.ok, false);
  assert.equal(report.problems[0]!.kind, "missing");
  assert.equal(report.problems[0]!.byManager["bun"], "absent");
});

test("compare: transitive differences are warnings by default", () => {
  const npm = lock("npm", { a: ["1.2.0"], b: ["2.0.0"], trans: ["3.0.0"] });
  const bun = lock("bun", { a: ["1.2.0"], b: ["2.0.0"], trans: ["2.9.0"] });
  const report = compareLocks([npm, bun], DECLARED, {
    ignore: new Set(),
    declaredFiles: ["package.json"],
    transitiveAsError: false,
    reportPlatform: false,
  });
  assert.equal(report.ok, true);
  assert.equal(report.exitCode, 0);
  assert.equal(report.warnings.length, 1);
  assert.equal(report.warnings[0]!.name, "trans");
});

test("compare: transitive errors with --transitive-error", () => {
  const npm = lock("npm", { a: ["1.2.0"], b: ["2.0.0"], trans: ["3.0.0"] });
  const bun = lock("bun", { a: ["1.2.0"], b: ["2.0.0"], trans: ["2.9.0"] });
  const report = compareLocks([npm, bun], DECLARED, {
    ignore: new Set(),
    declaredFiles: ["package.json"],
    transitiveAsError: true,
    reportPlatform: false,
  });
  assert.equal(report.ok, false);
  assert.equal(report.exitCode, 1);
  assert.equal(report.problems.length, 1);
});

test("compare: platform specific transitives are held back unless asked for", () => {
  const npm = lock("npm", { a: ["1.2.0"], b: ["2.0.0"], "@esbuild/linux-x64": ["1.0.0"] });
  const bun = lock("bun", { a: ["1.2.0"], b: ["2.0.0"] });
  const held = compareLocks([npm, bun], DECLARED, {
    ignore: new Set(),
    declaredFiles: ["package.json"],
    transitiveAsError: false,
    reportPlatform: false,
  });
  assert.equal(held.warnings.length, 0);
  assert.deepEqual(held.heldBack.map((entry) => entry.name), ["@esbuild/linux-x64"]);

  const reported = compareLocks([npm, bun], DECLARED, {
    ignore: new Set(),
    declaredFiles: ["package.json"],
    transitiveAsError: false,
    reportPlatform: true,
  });
  assert.equal(reported.warnings.length, 1);
  assert.equal(reported.warnings[0]!.name, "@esbuild/linux-x64");
});

test("compare: ignored names are skipped completely", () => {
  const npm = lock("npm", { a: ["1.2.0"], b: ["2.0.0"] });
  const bun = lock("bun", { a: ["9.9.9"], b: ["2.0.0"] });
  const report = compareLocks([npm, bun], DECLARED, {
    ignore: new Set(["a"]),
    declaredFiles: ["package.json"],
    transitiveAsError: false,
    reportPlatform: false,
  });
  assert.equal(report.ok, true);
  assert.equal(report.declaredChecked.includes("a"), false);
});

test("compare: three lockfiles all disagreeing produce one finding per name", () => {
  const npm = lock("npm", { a: ["1.0.0"] });
  const bun = lock("bun", { a: ["2.0.0"] });
  const yarn = lock("yarn", { a: ["3.0.0"] });
  const report = compareLocks([npm, bun, yarn], new Map([["a", "*"]]), {
    ignore: new Set(),
    declaredFiles: ["package.json"],
    transitiveAsError: false,
    reportPlatform: false,
  });
  assert.equal(report.problems.length, 1);
  assert.equal(Object.keys(report.problems[0]!.byManager).length, 3);
});
