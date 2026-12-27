import { parseJsonc } from "./jsonc.js";
import type { LockData } from "./types.js";

/**
 * Split a "name@version" reference the way bun writes it. Scoped names
 * keep their leading "@": the split happens at the last "@".
 *
 * npm aliases ("pkg": "npm:real@1.2.3") appear in bun.lock as
 * "pkg@npm:real@1.2.3". npm resolves the alias to the real version, so
 * the returned version is the real package version with the "npm:name@"
 * part removed. That keeps aliases comparable across managers.
 */
export function splitNameAtVersion(ref: string): { name: string; version: string } | null {
  // aliases: "pkg@npm:real@1.2.3" -> name "pkg", version "1.2.3"
  const npmIdx = ref.indexOf("@npm:");
  if (npmIdx > 0) {
    const name = ref.slice(0, npmIdx);
    const rest = ref.slice(npmIdx + 5);
    const innerAt = rest.lastIndexOf("@");
    const version = innerAt > 0 ? rest.slice(innerAt + 1) : rest;
    return { name, version };
  }
  const at = ref.lastIndexOf("@");
  if (at <= 0) return null;
  return { name: ref.slice(0, at), version: ref.slice(at + 1) };
}

/**
 * Parse bun's text lockfile (bun.lock, JSONC) into a LockData.
 * The binary bun.lockb is not supported; run "bun install" once to get
 * the text format.
 */
export function parseBunLock(text: string, file: string): LockData {
  const data: unknown = parseJsonc(text);
  if (!data || typeof data !== "object") {
    throw new Error(`${file}: not a JSON object`);
  }
  const lock = data as {
    workspaces?: Record<string, Record<string, unknown>>;
    packages?: Record<string, unknown>;
  };
  const resolved = new Map<string, Set<string>>();

  if (!lock.packages || typeof lock.packages !== "object") {
    throw new Error(`${file}: no "packages" map found`);
  }
  for (const [key, value] of Object.entries(lock.packages)) {
    if (!Array.isArray(value) || value.length === 0) continue;
    const first = value[0];
    if (typeof first !== "string") continue;
    const parts = splitNameAtVersion(first);
    if (!parts) continue;
    let set = resolved.get(parts.name);
    if (!set) {
      set = new Set();
      resolved.set(parts.name, set);
    }
    set.add(parts.version);
  }

  return { manager: "bun", file, resolved };
}
