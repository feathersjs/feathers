# Agent Instructions

## Project overview

- This repository is the Feathers v6 branch: a single top-level TypeScript package (`feathers`) with zero runtime dependencies.
- Source and tests live together in `src/`.
- Core areas include services, hooks, events/channels, routing, query parsing, HTTP (`createHandler` / `toNodeHandler`), SSE, and the fetch client.
- Feathers v6 does not include database adapters, authentication, schema packages, or CLI generators. Changes in the v5 (`dove`) branch for those packages are not directly applicable.

## Documentation

- `README.md` is the same as `llms.txt` (copied to `website/public/llms.txt` during the website build) and should always be kept up to date with the details and usage documented in `website/content/`.
- When changing documentation in `website/content/`, check for corresponding sections in `README.md` and update them to match.

## Code changes

- Keep changes small and consistent with the surrounding code structure, naming, and style.
- Do not add new comments in code unless they are truly necessary. Prefer self-explanatory names and code over comments. Do not add explanatory comments, JSDoc, or comments restating what the code does.
- Preserve existing unrelated comments and user work.
- Match existing conventions: TypeScript, ESM imports with `.js` extensions, 2-space indentation, no semicolons, single quotes, no trailing commas, print width 110.
- When backporting fixes from `dove`, adapt them to the v6 single-package layout rather than copying v5 package paths or imports.

## Tests and verification

- Add or update tests for every behavior change or bug fix.
- Tests use Vitest and are colocated with source files as `*.test.ts`.
- Run targeted tests while iterating:
  - `npx vitest run src/path/to/file.test.ts`
- Before finishing, verify:
  - `npx vitest run`
  - `npm run compile`
  - Prettier and ESLint on changed files (or `npm run lint`)
- Ensure TypeScript type-checking passes; Vitest also runs type tests.
