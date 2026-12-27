import {
  isPlatformSpecific,
  versionSet,
  type CompareOptions,
  type Finding,
  type LockData,
  type Report,
} from "./types.js";

function perManagerVersions(
  managers: readonly LockData[],
  name: string,
): { byManager: Record<string, string>; distinctSets: number } {
  const byManager: Record<string, string> = {};
  const distinct = new Set<string>();
  let anyPresent = false;
  for (const lock of managers) {
    const set = lock.resolved.get(name);
    if (set && set.size > 0) {
      anyPresent = true;
      const text = versionSet(set);
      byManager[lock.manager] = text;
      distinct.add(text);
    } else {
      byManager[lock.manager] = "absent";
    }
  }
  // a single manager means there is nothing to disagree with yet the
  // caller guarantees at least two lockfiles, so no special case needed
  void anyPresent;
  return { byManager, distinctSets: distinct.size };
}

/**
 * Compare every lockfile against the declared dependency set and
 * against each other. Declared dependencies that are missing from a
 * lockfile or resolve to different versions are errors. Transitive
 * differences are warnings unless transitiveAsError is set. Platform
 * specific transitive packages are held back unless reportPlatform is
 * set, because lockfiles built on different machines legitimately
 * disagree about them.
 */
export function compareLocks(
  managers: readonly LockData[],
  declared: ReadonlyMap<string, string>,
  options: CompareOptions,
): Report {
  const problems: Finding[] = [];
  const warnings: Finding[] = [];
  const heldBack: { name: string; reason: string }[] = [];
  const declaredChecked: string[] = [];

  const managerSummaries = managers.map((lock) => ({
    manager: lock.manager,
    file: lock.file,
    packages: lock.resolved.size,
  }));

  // 1. declared dependencies must exist everywhere and agree everywhere
  for (const [name, range] of declared) {
    if (options.ignore.has(name)) continue;
    declaredChecked.push(name);
    const { byManager, distinctSets } = perManagerVersions(managers, name);
    const missing = Object.values(byManager).some((value) => value === "absent");
    if (missing) {
      problems.push({ level: "error", kind: "missing", name, byManager });
      continue;
    }
    if (distinctSets > 1) {
      problems.push({
        level: "error",
        kind: "mismatch",
        name: `${name} (declared ${range})`,
        byManager,
      });
    }
  }

  // 2. transitive packages: differences are warnings by default
  const allNames = new Set<string>();
  for (const lock of managers) {
    for (const name of lock.resolved.keys()) allNames.add(name);
  }
  for (const name of [...allNames].sort()) {
    if (declared.has(name) || options.ignore.has(name)) continue;
    const { byManager, distinctSets } = perManagerVersions(managers, name);
    const anyAbsent = Object.values(byManager).some((value) => value === "absent");
    const differs = distinctSets > 1 || (anyAbsent && distinctSets >= 1 && managers.length > 1);
    if (!differs) continue;
    if (isPlatformSpecific(name) && !options.reportPlatform) {
      heldBack.push({ name, reason: "platform specific package" });
      continue;
    }
    const finding: Finding = {
      level: options.transitiveAsError ? "error" : "warning",
      kind: anyAbsent && distinctSets <= 1 ? "missing" : "mismatch",
      name,
      byManager,
    };
    if (finding.level === "error") problems.push(finding);
    else warnings.push(finding);
  }

  problems.sort(byNameThenKind);
  warnings.sort(byNameThenKind);
  const ok = problems.length === 0;
  return {
    ok,
    exitCode: ok ? 0 : 1,
    managers: managerSummaries,
    declaredChecked: declaredChecked.sort(),
    declaredFiles: [...options.declaredFiles],
    problems,
    warnings,
    heldBack,
  };
}

function byNameThenKind(a: Finding, b: Finding): number {
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  return a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0;
}
