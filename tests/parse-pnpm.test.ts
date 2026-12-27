import assert from "node:assert/strict";
import test from "node:test";
import { parsePnpmLock } from "../src/parse-pnpm.js";

test("pnpm: packages section with scoped names and peer suffixes", () => {
  const lock = `lockfileVersion: '9.0'

importers:
  .:
    dependencies:
      left-pad:
        specifier: ^1.3.0
        version: 1.3.0

packages:

  '@types/node@22.10.2':
    resolution: {integrity: sha512-aaa}

  left-pad@1.3.0:
    resolution: {integrity: sha512-bbb}

  pkg@1.0.0(peer@2.0.0):
    resolution: {integrity: sha512-ccc}

snapshots:

  left-pad@1.3.0: {}
`;
  const data = parsePnpmLock(lock, "pnpm-lock.yaml");
  assert.equal(data.manager, "pnpm");
  assert.deepEqual(data.resolved.get("left-pad"), new Set(["1.3.0"]));
  assert.deepEqual(data.resolved.get("@types/node"), new Set(["22.10.2"]));
  // the peer suffix is not part of the version, and the snapshots
  // section is not read again
  assert.deepEqual(data.resolved.get("pkg"), new Set(["1.0.0"]));
  assert.equal(data.resolved.size, 3);
});

test("pnpm: throws without a packages section", () => {
  assert.throws(() => parsePnpmLock("lockfileVersion: '9.0'\n", "pnpm-lock.yaml"), /no top level/);
});
