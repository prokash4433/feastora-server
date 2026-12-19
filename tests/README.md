# Tests

Layout follows `feastora-docs/testing-strategy.md`:

| Folder         | Contents                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------- |
| `unit/`        | services, utils and business rules without HTTP                                              |
| `integration/` | request-level tests against the Express app (supertest-style)                                |
| `factories/`   | `createUser(role)`, `createPackage(...)`, `createBooking(...)` builders shared by every test |

No test runner is installed yet: it is added together with the first Stage-2
test, after which `npm test` appears in `package.json`. `tsconfig.json`
already includes this folder so tests are type-checked, and
`tsconfig.build.json` excludes it from `dist/`.
