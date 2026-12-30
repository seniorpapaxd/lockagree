import { spawnSync } from "node:child_process";

/** One lockfile source: bytes from a git revision, or from the working tree. */
export interface LockSource {
  /** path as given on the command line, used for manager detection and display */
  path: string;
  /** git revision the bytes come from, or null for the working tree */
  ref: string | null;
}

/**
 * Split a positional into a path and an optional ref suffix. The last @
 * that is not part of an @{...} reflog expression separates them, so refs
 * like HEAD@{1} still work, and path@ forces the working tree for a file
 * whose name contains an @.
 */
export function splitRefSuffix(arg: string): LockSource {
  for (let i = arg.length - 1; i > 0; i -= 1) {
    if (arg[i] !== "@") continue;
    if (arg[i + 1] === "{") continue;
    const path = arg.slice(0, i);
    const ref = arg.slice(i + 1);
    if (ref === "") return { path, ref: null };
    return { path, ref };
  }
  return { path: arg, ref: null };
}

/** Display name used in reports, e.g. "bun.lock @ main". */
export function describeSource(source: LockSource): string {
  return source.ref === null ? source.path : `${source.path} @ ${source.ref}`;
}

/** Read one file's bytes at a git revision. Uses the git binary, no runtime deps. */
export function readFromRef(ref: string, path: string): string {
  const inRepo = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
  });
  if (inRepo.status !== 0) {
    throw new Error(
      `${path} @ ${ref}: git ref sources need to run inside a git repository`,
    );
  }
  // verify the ref first so a typo is a clear usage error, not a confusing
  // blob error about the path
  const verify = spawnSync("git", ["rev-parse", "--verify", `${ref}^{commit}`], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
  });
  if (verify.status !== 0) {
    throw new Error(`unknown git ref: ${ref}`);
  }
  const show = spawnSync("git", ["show", `${ref}:${path}`], {
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
  });
  if (show.status !== 0) {
    throw new Error(`${path} not found in git ref ${ref}`);
  }
  return show.stdout;
}
