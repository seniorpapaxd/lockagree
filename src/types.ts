/** Shared types for lockagree. */

/** A parsed lockfile: what it resolved and where it came from. */
export interface LockData {
  /** short manager label, e.g. "npm", "bun", "yarn" */
  manager: string;
  /** path the data was read from, as given on the command line */
  file: string;
  /**
   * package name to the set of resolved versions. Declared dependencies
   * and transitive packages both live here.
   */
  resolved: Map<string, Set<string>>;
}

export type FindingKind = "missing" | "mismatch";
export type FindingLevel = "error" | "warning";

export interface Finding {
  level: FindingLevel;
  kind: FindingKind;
  name: string;
  /** manager label to the versions it resolved, or "absent" */
  byManager: Record<string, string>;
}

export interface ManagerSummary {
  manager: string;
  file: string;
  packages: number;
}

export interface Report {
  ok: boolean;
  exitCode: 0 | 1;
  managers: ManagerSummary[];
  declaredChecked: string[];
  /** package.json files the declared set was unioned from */
  declaredFiles: string[];
  problems: Finding[];
  warnings: Finding[];
  /** transitive differences that were held back (platform specific or ignored) */
  heldBack: { name: string; reason: string }[];
}

export interface CompareOptions {
  /** names to skip completely */
  ignore: ReadonlySet<string>;
  /** package.json files the declared set was unioned from, echoed in the report */
  declaredFiles: readonly string[];
  /** treat transitive differences as errors instead of warnings */
  transitiveAsError: boolean;
  /** also report platform specific transitive differences (default: held back) */
  reportPlatform: boolean;
}

/** Versions of one name as a stable string, e.g. "1.2.3, 2.0.0". */
export function versionSet(versions: Iterable<string>): string {
  return [...new Set(versions)].sort(compareVersions).join(", ");
}

/** Ascending semver-ish sort. Falls back to plain comparison when needed. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.+-]/).map((part) => (/^\d+$/.test(part) ? Number(part) : part));
  const pb = b.split(/[.+-]/).map((part) => (/^\d+$/.test(part) ? Number(part) : part));
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const x = pa[i];
    const y = pb[i];
    if (x === undefined) {
      // a ran out while b continues: all zero extras mean equal, a
      // prerelease extension on b means a (the release) sorts higher,
      // otherwise b is a longer release and sorts higher
      const rest = pb.slice(i);
      if (rest.every((p) => p === 0)) return 0;
      return rest.some((p) => typeof p !== "number") ? 1 : -1;
    }
    if (y === undefined) {
      const rest = pa.slice(i);
      if (rest.every((p) => p === 0)) return 0;
      return rest.some((p) => typeof p !== "number") ? -1 : 1;
    }
    if (typeof x === "number" && typeof y === "number") {
      if (x !== y) return x - y;
    } else {
      const sx = String(x);
      const sy = String(y);
      if (sx !== sy) return sx < sy ? -1 : 1;
    }
  }
  return 0;
}

/**
 * True for packages that exist per platform (esbuild, rollup and swc
 * native binaries and friends). Lockfiles built on different machines
 * legitimately disagree about these, so they are held back by default.
 */
export function isPlatformSpecific(name: string): boolean {
  if (/^@(esbuild|rollup|swc|napi-rs|biomejs)\/.+/.test(name)) return true;
  return /-(linux|darwin|win32|android|freebsd|openbsd|netbsd|sunos|aix|alpine|musl|gnu)-(x64|arm64|ia32|armv6|armv7|ppc64|ppc64le|s390x|riscv64|loong64|mips64|universal)(-.+)?$/.test(
    name,
  );
}
