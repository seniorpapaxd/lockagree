import type { LockData } from "./types.js";

interface NpmPackageEntry {
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

interface NpmLockFile {
  lockfileVersion?: number;
  packages?: Record<string, NpmPackageEntry>;
  dependencies?: Record<string, NpmPackageEntry & { dependencies?: Record<string, NpmPackageEntry> }>;
}

/** package name from a packages-map key such as "node_modules/a/node_modules/@x/y" */
function packageNameFromKey(key: string): string | null {
  const parts = key.split("node_modules/").filter((part) => part.length > 0);
  const last = parts.at(-1);
  return last ?? null;
}

function addVersion(resolved: Map<string, Set<string>>, name: string, version: string): void {
  if (!name || !version) return;
  let set = resolved.get(name);
  if (!set) {
    set = new Set();
    resolved.set(name, set);
  }
  set.add(version);
}

function collectV1(
  deps: Record<string, NpmPackageEntry & { dependencies?: Record<string, NpmPackageEntry> }>,
  resolved: Map<string, Set<string>>,
): void {
  for (const [name, entry] of Object.entries(deps)) {
    if (typeof entry.version === "string") addVersion(resolved, name, entry.version);
    if (entry.dependencies) collectV1(entry.dependencies, resolved);
  }
}

/**
 * Parse npm package-lock.json (v2/v3 "packages" map, with v1
 * "dependencies" as a fallback) into a LockData. Declared dependencies
 * are not taken from here; the CLI reads package.json for that.
 */
export function parseNpmLock(text: string, file: string): LockData {
  const data: unknown = JSON.parse(text);
  if (!data || typeof data !== "object") {
    throw new Error(`${file}: not a JSON object`);
  }
  const lock = data as NpmLockFile;
  const resolved = new Map<string, Set<string>>();

  if (lock.packages && typeof lock.packages === "object") {
    for (const [key, entry] of Object.entries(lock.packages)) {
      if (!entry || key === "") continue;
      const name = packageNameFromKey(key);
      if (name && typeof entry.version === "string") {
        addVersion(resolved, name, entry.version);
      }
    }
  } else if (lock.dependencies && typeof lock.dependencies === "object") {
    collectV1(lock.dependencies, resolved);
  } else {
    throw new Error(`${file}: no "packages" or "dependencies" map found`);
  }

  return { manager: "npm", file, resolved };
}
