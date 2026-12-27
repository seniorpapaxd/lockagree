import { readFileSync } from "node:fs";

/** The dependencies a package.json declares, for the check itself. */
export interface DeclaredDependencies {
  file: string;
  /** name to declared range (ranges are only used for display) */
  names: Map<string, string>;
}

/**
 * Read dependencies, devDependencies and optionalDependencies from a
 * package.json. Peer dependencies are not checked: they describe what
 * a consumer should provide, not what the lockfile must resolve.
 */
export function readDeclared(file: string): DeclaredDependencies {
  const raw = readFileSync(file, "utf8");
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object") {
    throw new Error(`${file}: not a JSON object`);
  }
  const pkg = data as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
  };
  const names = new Map<string, string>();
  for (const group of [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies]) {
    if (!group || typeof group !== "object") continue;
    for (const [name, range] of Object.entries(group)) {
      if (!names.has(name)) names.set(name, String(range));
    }
  }
  if (names.size === 0) {
    throw new Error(`${file}: no dependencies, devDependencies or optionalDependencies found`);
  }
  return { file, names };
}
