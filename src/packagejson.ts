import { readFileSync } from "node:fs";

/** The dependencies a package.json declares, for the check itself. */
export interface DeclaredDependencies {
  file: string;
  /** name to declared range (ranges are only used for display) */
  names: Map<string, string>;
}

export interface DeclaredMany {
  /** union of every file's declared dependencies, first file wins on clashes */
  names: Map<string, string>;
  files: string[];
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

/**
 * Union the declared dependencies of several package.json files. This
 * is what a monorepo check needs: the root and each workspace declare
 * their own subset, and every one of them must resolve identically in
 * every lockfile. When two files declare the same name, the first
 * file's range is kept for display; the check itself is identical
 * either way.
 */
export function readDeclaredMany(files: readonly string[]): DeclaredMany {
  const names = new Map<string, string>();
  for (const file of files) {
    for (const [name, range] of readDeclared(file).names) {
      if (!names.has(name)) names.set(name, range);
    }
  }
  if (names.size === 0) {
    throw new Error(
      `${files.join(", ")}: no dependencies, devDependencies or optionalDependencies found`,
    );
  }
  return { names, files: [...files] };
}
