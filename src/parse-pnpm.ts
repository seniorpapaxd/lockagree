import type { LockData } from "./types.js";

/**
 * Parse pnpm-lock.yaml (v6 through v9) into a LockData, without a yaml
 * dependency. Only the top level "packages" section is read; keys look
 * like:
 *
 *   packages:
 *     left-pad@1.3.0:
 *       resolution: {integrity: ...}
 *     '@types/node@22.10.2':
 *       resolution: {integrity: ...}
 *     pkg@1.0.0(peer@2.0.0):
 *       resolution: {...}
 *
 * Scoped names are quoted because they start with "@". Peer suffixes in
 * parentheses are part of the resolution, not the version, so they are
 * stripped.
 */
export function parsePnpmLock(text: string, file: string): LockData {
  const resolved = new Map<string, Set<string>>();
  const lines = text.split(/\r?\n/);

  // find the top level "packages:" section (yaml uses two space indents
  // for its keys under it)
  let index = 0;
  while (index < lines.length && !/^packages:\s*$/.test(lines[index]!)) index += 1;
  if (index >= lines.length) {
    throw new Error(`${file}: no top level "packages:" section found`);
  }
  index += 1;

  const add = (name: string, version: string): void => {
    if (!name || !version) return;
    let set = resolved.get(name);
    if (!set) {
      set = new Set();
      resolved.set(name, set);
    }
    set.add(version);
  };

  for (; index < lines.length; index += 1) {
    const line = lines[index]!;
    // a new top level key ends the packages section
    if (/^\S/.test(line) && line.trim().length > 0) break;
    const keyMatch = /^ {2}['"]?([^'"].*?)['"]?:\s*$/.exec(line);
    if (!keyMatch) continue;
    // "name@version" with an optional "(peer@x.y.z)" suffix
    const raw = keyMatch[1]!.replace(/\(.*\)$/, "");
    const at = raw.lastIndexOf("@");
    if (at > 0) add(raw.slice(0, at), raw.slice(at + 1));
  }

  if (resolved.size === 0) {
    throw new Error(`${file}: no packages found under "packages:"`);
  }
  return { manager: "pnpm", file, resolved };
}
