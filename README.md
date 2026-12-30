# lockagree

[![CI](https://github.com/seniorpapaxd/lockagree/actions/workflows/ci.yml/badge.svg)](https://github.com/seniorpapaxd/lockagree/actions/workflows/ci.yml)

Check that lockfiles from different package managers resolve the same
dependency versions.

A repo that ships both `package-lock.json` and `bun.lock` (or `yarn.lock`)
gets built by two different tools. When one lockfile is regenerated and the
other is left stale, npm and bun compile and test against different versions
of the same dependency and nothing notices. lockagree notices.

```
$ npx github:seniorpapaxd/lockagree#v0.4.0
npm: package-lock.json (32 packages)
bun: bun.lock (32 packages)

declared dependencies checked: 3
all declared dependencies resolve to identical versions
```

```
$ npx github:seniorpapaxd/lockagree#v0.4.0
npm: package-lock.json (32 packages)
bun: bun.lock (32 packages)

declared dependencies checked: 2

problem: typescript (declared ~5.8.0)
  npm: 5.8.3
  bun: 5.9.3
  lockfiles resolve different versions
```

## What it checks

- Every dependency declared in package.json must be present in every
  lockfile. Missing in one is an error.
- Every declared dependency must resolve to the same version set in every
  lockfile. A difference is an error.
- Transitive packages that resolve differently are warnings by default.
  Use `--transitive-error` to make them errors.
- Platform specific packages (esbuild, rollup, swc native binaries and
  friends) are held back by default, because lockfiles built on different
  machines legitimately disagree about them. Use `--report-platform` to
  see them as warnings.
- `--ignore <name>` skips a package completely, repeatable, commas allowed.

## Usage

```
lockagree                    # scan the current directory
lockagree path/to/project    # scan a directory
lockagree package-lock.json bun.lock   # explicit files
```

| Option | What it does |
| --- | --- |
| `--package-json <file>` | Which package.json supplies the declared dependency list |
| `--ignore <name>` | Skip a package, repeatable, commas allowed |
| `--transitive-error` | Fail on transitive differences instead of warning |
| `--report-platform` | Also warn about platform specific packages |
| `--json` | Print a machine readable report |
| `--version` | Print the version |

Exit codes: 0 all lockfiles agree, 1 disagreements found, 2 usage or input
error.

## Supported lockfiles

| Manager | Files | Notes |
| --- | --- | --- |
| npm | `package-lock.json`, `npm-shrinkwrap.json` | v2 and v3, with a v1 fallback |
| bun | `bun.lock` | Text format. The binary `bun.lockb` is not supported, run `bun install` once to get the text format |
| yarn | `yarn.lock` | Classic and berry share the syntax |
| pnpm | `pnpm-lock.yaml` | v6 through v9, packages section only |

npm aliases (`pkg: "npm:real@1.2.3"`) are
compared by the real resolved version, which is what npm records.

## Compare against a git ref

A lockfile path can carry a @ref suffix to read that file from a git
revision instead of the working tree. The CI flow from issue #2:
compare the PR's package-lock.json against the base branch's bun.lock,
so a PR that updates one manager's lockfile but leaves the other
behind is caught:

```
lockagree package-lock.json bun.lock@origin/main
```

Refs can be branches, tags, short hashes, even HEAD@{1}. A trailing @
(bun.lock@) reads the working tree. Needs git on PATH. The same
manager cannot be given twice, even from different refs; lockagree
compares across managers, not revisions of one manager.

## Monorepos

`--package-json` is repeatable, so list the root plus every workspace
and the union of their declared dependencies is checked against every
lockfile:

```
lockagree . \
  --package-json package.json \
  --package-json packages/app/package.json \
  --package-json packages/cli/package.json
```

## Use it in CI

Add this to a workflow after your build:

```yaml
- name: Check lockfile agreement
  run: npx -y github:seniorpapaxd/lockagree#v0.4.0
```

Or as a reusable action:

```yaml
- uses: seniorpapaxd/lockagree@v0.4.0
  with:
    working-directory: ./
```

The action fails the job when lockfiles disagree, so a stale lockfile turns
CI red instead of shipping two different dependency trees.

## Development

```
npm ci
npm run lint    # tsc --noEmit
npm test        # node:test through tsx
npm run build   # emit dist/
npm run selfcheck   # run lockagree on this repo's own lockfiles
```

The `generated-*` fixtures in `tests/fixtures/` were produced by running
real npm and bun 1.5.0 on small package.json files, including a stale lock
scenario. See `tests/fixtures/README.md`.

## License

MIT
