import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");
const CLI = join(repoRoot, "src", "cli.ts");

function run(args: readonly string[], cwd?: string) {
  return spawnSync(process.execPath, ["--import", "tsx", CLI, ...args], {
    cwd: cwd ?? repoRoot,
    encoding: "utf8",
  });
}

test("cli: agreeing fixture exits 0", () => {
  const result = run([join(repoRoot, "tests", "fixtures", "agree")]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout!, /all declared dependencies resolve to identical versions/);
});

test("cli: drift fixture exits 1 and names the package", () => {
  const result = run([join(repoRoot, "tests", "fixtures", "drift")]);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout!, /typescript/);
  assert.match(result.stdout!, /lockfiles resolve different versions/);
});

test("cli: missing fixture exits 1 and reports absence", () => {
  const result = run([join(repoRoot, "tests", "fixtures", "missing")]);
  assert.equal(result.status, 1);
  assert.match(result.stdout!, /declared but missing from a lockfile/);
});

test("cli: json mode prints a machine readable report", () => {
  const result = run(["--json", join(repoRoot, "tests", "fixtures", "agree")]);
  assert.equal(result.status, 0);
  const report = JSON.parse(result.stdout!) as { ok: boolean; managers: unknown[] };
  assert.equal(report.ok, true);
  assert.equal(report.managers.length, 3);
});

test("cli: explicit files are accepted", () => {
  const dir = join(repoRoot, "tests", "fixtures", "agree");
  const result = run([
    join(dir, "package-lock.json"),
    join(dir, "bun.lock"),
    "--package-json",
    join(dir, "package.json"),
  ]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("cli: a single lockfile is a usage error", () => {
  const dir = join(repoRoot, "tests", "fixtures", "agree");
  const result = run([join(dir, "package-lock.json")]);
  assert.equal(result.status, 2);
  assert.match(result.stderr!, /at least two/);
});

test("cli: unknown option is a usage error", () => {
  const result = run(["--nope"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr!, /unknown option/);
});

test("cli: help exits 0", () => {
  const result = run(["--help"]);
  assert.equal(result.status, 0);
  assert.match(result.stdout!, /Usage/);
});

test("cli: ignore keeps a drifting declared dependency green", () => {
  const dir = join(repoRoot, "tests", "fixtures", "drift");
  const result = run(["--ignore", "typescript", dir]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("cli: real generated lockfiles from npm and bun agree", () => {
  const result = run([join(repoRoot, "tests", "fixtures", "generated-agree")]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout!, /all declared dependencies resolve to identical versions/);
});

test("cli: real generated drift pair from npm and bun exits 1", () => {
  const result = run([join(repoRoot, "tests", "fixtures", "generated-drift")]);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout!, /npm: 5\.8\.3/);
  assert.match(result.stdout!, /bun: 5\.9\.3/);
});
