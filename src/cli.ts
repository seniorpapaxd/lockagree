#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compareLocks } from "./compare.js";
import { parseBunLock } from "./parse-bun.js";
import { parseNpmLock } from "./parse-npm.js";
import { parsePnpmLock } from "./parse-pnpm.js";
import { parseYarnLock } from "./parse-yarn.js";
import { readDeclaredMany } from "./packagejson.js";
import type { LockData, Report } from "./types.js";

const VERSION = "0.3.0";

const USAGE = `lockagree ${VERSION}
Check that lockfiles from different package managers resolve the same
dependency versions.

Usage:
  lockagree [paths...] [options]

Paths can be a project directory (lockfiles are auto detected) or
explicit lockfile files. With no paths the current directory is used.

Options:
  --package-json <file>   package.json to read declared dependencies from
                          (default: <directory>/package.json)
  --ignore <name>         skip a package, repeatable, commas allowed
  --transitive-error      treat transitive differences as errors
  --report-platform       also report platform specific packages
  --json                  print a machine readable report
  --version               print the version
  --help                  show this help

Exit codes:
  0  all lockfiles agree
  1  disagreements found (see problems, or warnings with --transitive-error)
  2  usage or input error

Supported lockfiles: package-lock.json, npm-shrinkwrap.json, bun.lock,
yarn.lock. The binary bun.lockb is not supported.`;

interface CliArgs {
  paths: string[];
  packageJsonFiles: string[];
  ignore: Set<string>;
  transitiveError: boolean;
  reportPlatform: boolean;
  json: boolean;
  help: boolean;
  version: boolean;
}

function parseArgs(argv: readonly string[]): CliArgs {
  const args: CliArgs = {
    paths: [],
    packageJsonFiles: [],
    ignore: new Set(),
    transitiveError: false,
    reportPlatform: false,
    json: false,
    help: false,
    version: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    switch (arg) {
      case "--help":
      case "-h":
        args.help = true;
        break;
      case "--version":
        args.version = true;
        break;
      case "--json":
        args.json = true;
        break;
      case "--transitive-error":
        args.transitiveError = true;
        break;
      case "--report-platform":
        args.reportPlatform = true;
        break;
      case "--ignore": {
        const value = argv[++i];
        if (!value) throw new Error("--ignore needs a package name");
        for (const name of value.split(",")) {
          const trimmed = name.trim();
          if (trimmed) args.ignore.add(trimmed);
        }
        break;
      }
      case "--package-json": {
        const value = argv[++i];
        if (!value) throw new Error("--package-json needs a file path");
        args.packageJsonFiles.push(value);
        break;
      }
      default:
        if (arg.startsWith("-")) throw new Error(`unknown option: ${arg}`);
        args.paths.push(arg);
        break;
    }
  }
  return args;
}

const LOCKFILE_NAMES = [
  "package-lock.json",
  "npm-shrinkwrap.json",
  "bun.lock",
  "yarn.lock",
  "pnpm-lock.yaml",
] as const;

function detectLockfiles(directory: string): string[] {
  const found = LOCKFILE_NAMES.filter((name) => existsSync(resolve(directory, name)));
  return found.map((name) => resolve(directory, name));
}

function parseLockfile(file: string): LockData {
  const text = readFileSync(file, "utf8");
  const name = basename(file);
  switch (name) {
    case "package-lock.json":
    case "npm-shrinkwrap.json":
      return parseNpmLock(text, file);
    case "bun.lock":
      return parseBunLock(text, file);
    case "yarn.lock":
      return parseYarnLock(text, file);
    case "pnpm-lock.yaml":
      return parsePnpmLock(text, file);
    case "bun.lockb":
      throw new Error(
        `${file}: the binary bun.lockb is not supported, run "bun install" once to get the text bun.lock`,
      );
    default:
      throw new Error(
        `${file}: unsupported lockfile name, expected one of: ${LOCKFILE_NAMES.join(", ")}`,
      );
  }
}

function resolveInputs(args: CliArgs): { lockfiles: string[]; packageJsonFiles: string[] } {
  let directories: string[] = [];
  let lockfiles: string[] = [];
  if (args.paths.length === 0) {
    directories = [process.cwd()];
  } else {
    for (const path of args.paths) {
      const absolute = isAbsolute(path) ? path : resolve(process.cwd(), path);
      if (!existsSync(absolute)) throw new Error(`path does not exist: ${path}`);
      if (statSync(absolute).isDirectory()) directories.push(absolute);
      else lockfiles.push(absolute);
    }
  }
  for (const directory of directories) {
    lockfiles.push(...detectLockfiles(directory));
  }
  lockfiles = [...new Set(lockfiles)];
  if (lockfiles.length === 0) {
    throw new Error(
      `no lockfiles found, expected one or more of: ${LOCKFILE_NAMES.join(", ")}`,
    );
  }
  if (lockfiles.length === 1) {
    throw new Error(
      `only one lockfile found (${basename(lockfiles[0]!)}), lockagree needs at least two to compare`,
    );
  }
  const managers = lockfiles.map((file) => basename(file));
  if (new Set(managers).size !== managers.length) {
    throw new Error(`the same lockfile type was given twice: ${managers.join(", ")}`);
  }
  // --package-json is repeatable so a monorepo can list the root plus
  // every workspace; the union of their declared dependencies is checked
  const packageJsonFiles = args.packageJsonFiles.map((file) =>
    isAbsolute(file) ? file : resolve(process.cwd(), file),
  );
  if (packageJsonFiles.length === 0) {
    packageJsonFiles.push(resolve(directories[0] ?? process.cwd(), "package.json"));
  }
  for (const file of packageJsonFiles) {
    if (!existsSync(file)) {
      throw new Error(`package.json not found at ${file}, check the --package-json paths`);
    }
  }
  return { lockfiles, packageJsonFiles };
}

function renderText(report: Report): string {
  const lines: string[] = [];
  for (const manager of report.managers) {
    lines.push(`${manager.manager}: ${manager.file} (${manager.packages} packages)`);
  }
  lines.push("");
  lines.push(`declared dependencies checked: ${report.declaredChecked.length}`);
  lines.push(`package.json files: ${report.declaredFiles.length}`);
  if (report.problems.length === 0) {
    lines.push("all declared dependencies resolve to identical versions");
  }
  for (const problem of report.problems) {
    lines.push("");
    lines.push(`problem: ${problem.name}`);
    for (const [manager, versions] of Object.entries(problem.byManager)) {
      lines.push(`  ${manager}: ${versions}`);
    }
    lines.push(
      problem.kind === "missing"
        ? "  declared but missing from a lockfile"
        : "  lockfiles resolve different versions",
    );
  }
  if (report.warnings.length > 0) {
    lines.push("");
    lines.push(`warnings (${report.warnings.length})`);
    for (const warning of report.warnings) {
      const detail = Object.entries(warning.byManager)
        .map(([manager, versions]) => `${manager}=${versions}`)
        .join(" ");
      lines.push(`  ${warning.name}: ${detail}`);
    }
  }
  if (report.heldBack.length > 0) {
    lines.push("");
    lines.push(
      `held back: ${report.heldBack.length} platform specific differences (use --report-platform to see them)`,
    );
  }
  return lines.join("\n");
}

export function main(argv: readonly string[]): number {
  let args: CliArgs;
  try {
    args = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`lockagree: ${(error as Error).message}\n\n${USAGE}\n`);
    return 2;
  }
  if (args.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (args.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  let lockPaths: string[];
  let declaredFiles: string[];
  try {
    const inputs = resolveInputs(args);
    lockPaths = inputs.lockfiles;
    declaredFiles = inputs.packageJsonFiles;
  } catch (error) {
    process.stderr.write(`lockagree: ${(error as Error).message}\n`);
    return 2;
  }

  let locks: LockData[];
  let declared: Map<string, string>;
  try {
    locks = lockPaths.map((file) => parseLockfile(file));
    declared = readDeclaredMany(declaredFiles).names;
  } catch (error) {
    process.stderr.write(`lockagree: ${(error as Error).message}\n`);
    return 2;
  }

  const report = compareLocks(locks, declared, {
    ignore: args.ignore,
    declaredFiles,
    transitiveAsError: args.transitiveError,
    reportPlatform: args.reportPlatform,
  });

  if (args.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`${renderText(report)}\n`);
  }
  return report.exitCode;
}

const isEntry = (() => {
  try {
    if (!process.argv[1]) return false;
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isEntry) {
  process.exit(main(process.argv.slice(2)));
}
