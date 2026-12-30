import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { splitRefSuffix, describeSource } from "../src/gitref.js";

const here = new URL(".", import.meta.url).pathname;
const repoRoot = join(here, "..");
const CLI = join(repoRoot, "src", "cli.ts");

function run(args: readonly string[], cwd: string) {
  // the tsx import resolves from the working directory, which for these
  // tests is a temp dir outside the repo, so invoke the tsx binary by path
  return spawnSync(join(repoRoot, "node_modules", ".bin", "tsx"), [CLI, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    "git",
    ["-c", "user.email=test@example.com", "-c", "user.name=test", ...args],
    { cwd, encoding: "utf8" },
  ).trim();
}

const LOCK_BASE = {
  name: "ref-fixture",
  lockfileVersion: 3,
  requires: true,
  packages: {
    "": { name: "ref-fixture", dependencies: { typescript: "^5.5.0" } },
    "node_modules/typescript": {
      version: "5.5.4",
      resolved: "https://registry.npmjs.org/typescript/-/typescript-5.5.4.tgz",
      integrity: "sha512-AAABBBCCCCDDDDEEEEFFFFGGGGHHHHIIIIJJJJKKKKLLLLMMMMNNNNOOOOPPPPQQQQ",
      dev: true,
    },
  },
};

function bunLock(version: string): string {
  return `{
  "lockfileVersion": 2,
  "workspaces": {
    "": {
      "dependencies": {
        "typescript": "^5.5.0",
      },
    },
  },
  "packages": {
    "typescript": ["typescript@${version}", "sha512-AAABBBCCCCDDDDEEEEFFFFGGGGHHHHIIIIJJJJKKKKLLLLMMMMNNNNOOOOPPPPQQQQ", {}, "b9d1ac21"],
  },
}
`;
}

test("splitRefSuffix: last @ separates path and ref", () => {
  assert.deepEqual(splitRefSuffix("bun.lock@origin/main"), { path: "bun.lock", ref: "origin/main" });
  assert.deepEqual(splitRefSuffix("bun.lock@HEAD@{1}"), { path: "bun.lock", ref: "HEAD@{1}" });
  assert.deepEqual(splitRefSuffix("bun.lock@"), { path: "bun.lock", ref: null });
  assert.deepEqual(splitRefSuffix("bun.lock"), { path: "bun.lock", ref: null });
  assert.deepEqual(splitRefSuffix("@weird-lock"), { path: "@weird-lock", ref: null });
});

test("describeSource: ref sources show their revision", () => {
  assert.equal(describeSource({ path: "bun.lock", ref: "main" }), "bun.lock @ main");
  assert.equal(describeSource({ path: "bun.lock", ref: null }), "bun.lock");
});

test("cli: the PR flow, disk npm lock against the base branch bun lock", () => {
  const dir = mkdtempSync(join(tmpdir(), "lockagree-ref-"));
  try {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ dependencies: { typescript: "^5.5.0" } }));
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify(LOCK_BASE));
    writeFileSync(join(dir, "bun.lock"), bunLock("5.5.4"));
    git(dir, "init", "-q");
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "base");
    git(dir, "tag", "base");

    // the PR bumps npm's resolved version but forgets bun.lock entirely:
    // compare the PR's npm lock (disk) against the base branch's bun lock
    const bumped = JSON.parse(JSON.stringify(LOCK_BASE));
    bumped.packages["node_modules/typescript"].version = "5.9.3";
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify(bumped));

    const caught = run(["package-lock.json", "bun.lock@base"], dir);
    assert.equal(caught.status, 1, caught.stdout + caught.stderr);
    assert.match(caught.stdout!, /typescript/);
    assert.match(caught.stdout!, /npm: 5\.9\.3/);
    assert.match(caught.stdout!, /bun\.lock @ base/);

    // the committed state itself agrees across managers at the base ref
    const clean = run(["package-lock.json@base", "bun.lock@base"], dir);
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    assert.match(clean.stdout!, /package-lock\.json @ base/);

    // the same files in the working tree also agree once bun is bumped
    writeFileSync(join(dir, "bun.lock"), bunLock("5.9.3"));
    const fixed = run(["package-lock.json", "bun.lock"], dir);
    assert.equal(fixed.status, 0, fixed.stdout + fixed.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("cli: ref usage errors are clean exit 2s", () => {
  const dir = mkdtempSync(join(tmpdir(), "lockagree-ref-err-"));
  try {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ dependencies: { typescript: "^5.5.0" } }));
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify(LOCK_BASE));
    writeFileSync(join(dir, "bun.lock"), bunLock("5.5.4"));
    git(dir, "init", "-q");
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "base");
    git(dir, "tag", "base");

    const badRef = run(["package-lock.json", "bun.lock@no-such-ref"], dir);
    assert.equal(badRef.status, 2, badRef.stdout + badRef.stderr);
    assert.match(badRef.stderr!, /unknown git ref/);

    const missing = run(["package-lock.json", "yarn.lock@base"], dir);
    assert.equal(missing.status, 2, missing.stdout + missing.stderr);
    assert.match(missing.stderr!, /not found in git ref/);

    const outside = mkdtempSync(join(tmpdir(), "lockagree-norepo-"));
    try {
      // mirror the repo files so input resolution gets past the disk
      // checks and the error comes from the git requirement itself
      writeFileSync(join(outside, "package.json"), JSON.stringify({ dependencies: { typescript: "^5.5.0" } }));
      writeFileSync(join(outside, "package-lock.json"), JSON.stringify(LOCK_BASE));
      const noRepo = run(["package-lock.json", "bun.lock@base"], outside);
      assert.equal(noRepo.status, 2, noRepo.stdout + noRepo.stderr);
      assert.match(noRepo.stderr!, /inside a git repository/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }

    const sameManager = run(["package-lock.json", "package-lock.json@base"], dir);
    assert.equal(sameManager.status, 2, sameManager.stdout + sameManager.stderr);
    assert.match(sameManager.stderr!, /across managers/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
