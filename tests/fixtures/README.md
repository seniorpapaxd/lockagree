# Fixtures

The `agree`, `drift` and `missing` fixtures are hand written for speed
and full control over every edge case.

The `generated-*` fixtures were produced by real tools:

- `generated-agree`: `npm install --package-lock-only` and `bun install`
  (bun 1.5.0) run on the same package.json.
- `generated-drift`: the same, then the typescript range was changed from
  `^5.5.0` to `~5.8.0` and only npm's lockfile was regenerated. bun's
  lockfile kept the old resolution, which is the classic stale lock
  scenario lockagree exists to catch.

Regenerate them any time; do not hand edit the `generated-*` files.
