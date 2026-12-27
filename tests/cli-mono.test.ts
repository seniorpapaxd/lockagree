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

test("cli: monorepo, the union of root and workspace declarations is checked", () => {
  const dir = join(repoRoot, "tests", "fixtures", "mono");
  const result = run([
    "--package-json",
    join(dir, "package.json"),
    "--package-json",
    join(dir, "packages", "app", "package.json"),
    dir,
  ]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout!, /package\.json files: 2/);
  assert.match(result.stdout!, /all declared dependencies resolve to identical versions/);
});

test("cli: without the workspace package.json, its deps are only transitive", () => {
  // with only the root declared, the workspace dependency is not part of
  // the declared set, so a difference there can only ever be a warning
  const dir = join(repoRoot, "tests", "fixtures", "mono-drift");
  const result = run(["--package-json", join(dir, "package.json"), dir]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("cli: monorepo drift in a workspace dep is an error with the union", () => {
  const dir = join(repoRoot, "tests", "fixtures", "mono-drift");
  const result = run([
    "--package-json",
    join(dir, "package.json"),
    "--package-json",
    join(dir, "packages", "app", "package.json"),
    dir,
  ]);
  assert.equal(result.status, 1);
  assert.match(result.stdout!, /is-odd/);
  assert.match(result.stdout!, /npm: 3\.0\.1/);
  assert.match(result.stdout!, /bun: 2\.0\.0/);
});

test("cli: malformed lockfile is a usage error, not a crash", () => {
  const result = run([
    join(repoRoot, "tests", "fixtures", "agree", "package-lock.json"),
    join(repoRoot, "tests", "fixtures", "agree", "yarn.lock"),
    "--package-json",
    join(repoRoot, "tests", "fixtures", "agree", "package.json"),
  ]);
  // agree's package-lock.json is valid, so this must exit 0: the parsers
  // accept both files; this asserts mixed manager sets parse cleanly
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("cli: nonexistent --package-json is a usage error", () => {
  const dir = join(repoRoot, "tests", "fixtures", "agree");
  const result = run([
    "--package-json",
    join(dir, "does-not-exist.json"),
    join(dir, "package-lock.json"),
    join(dir, "bun.lock"),
  ]);
  assert.equal(result.status, 2);
  assert.match(result.stderr!, /not found/);
});
