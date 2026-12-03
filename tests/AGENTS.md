# Test guidelines

## Test value

- Add tests for meaningful product contracts, cross-cutting behavior, or regressions that are difficult to catch during normal development.
- Before creating a standalone suite for auxiliary behavior, weigh its regression signal against its execution and maintenance cost. Avoid low-impact, isolated tests that do not give developers useful feedback.
- Prefer checking behavior through an existing consumer when that provides adequate coverage.
- Do not export an internal helper solely to make it importable from a test. Keep implementation details private unless production code needs the export.

## Test maintenance

- When removing tests, update source comments that refer to them and remove exports that existed only for those tests.
- Keep shared test setup in `harness.mjs` and test substitutes in `stubs/`.

## Running tests

Use `pnpm test`. It runs Node's built-in test runner through `harness.mjs` and discovers root-level `*.test.mjs` and `*.test.ts` files.

