import type { LockData } from "./types.js";

/**
 * Parse yarn.lock (classic v1 and berry share the syntax) into a
 * LockData. Entries look like:
 *
 *   "@scope/pkg@^1.0.0", "@scope/pkg@^1.2.0":
 *     version "1.4.0"
 *
 * A block may list several keys separated by commas. Every key maps to
 * the same resolved version. The package name ends at the last "@",
 * which keeps scoped names such as "@scope/pkg" intact.
 */
export function parseYarnLock(text: string, file: string): LockData {
  const resolved = new Map<string, Set<string>>();
  let currentNames: string[] = [];

  const flush = (version: string): void => {
    for (const name of currentNames) {
      let set = resolved.get(name);
      if (!set) {
        set = new Set();
        resolved.set(name, set);
      }
      set.add(version);
    }
  };

  for (const line of text.split(/\r?\n/)) {
    if (line.length === 0 || line.startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      const key = line.replace(/:\s*$/, "").trim();
      currentNames = [];
      for (const part of key.split(", ")) {
        const ref = part.replace(/^"|"$/g, "");
        const at = ref.lastIndexOf("@");
        if (at > 0) currentNames.push(ref.slice(0, at));
      }
      continue;
    }
    const versionMatch = /^\s+version\s+"([^"]+)"/.exec(line);
    if (versionMatch) flush(versionMatch[1]!);
  }

  return { manager: "yarn", file, resolved };
}
