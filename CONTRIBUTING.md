# Contributing

Thanks for looking at `reg-asset-issuance-gateway`. This is a reference
implementation for a SEP-8 regulated asset issuance and redemption gateway
on Stellar, and Phase 2 is organised as a set of GitHub issues intended for
Stellar Wave Program contributors. This guide covers dev setup, how to run
things locally, and how to pick up and submit an issue.

## Dev setup

Requirements:

- Node.js 20+
- A Redis 7 instance reachable at `REDIS_URL` (see
  [README.md](./README.md#requirements) for local options, including
  Docker and WSL for Windows)

```bash
npm install
cp .env.example .env
```

Fill in `.env` with issuer/distributor keys from `npm run
provision:testnet` (see the [README](./README.md) for the full setup
walkthrough).

## Running things locally

```bash
npm run lint      # ESLint
npm run format    # Prettier check
npm run test      # Vitest, against a real Redis (see below)
npm run build     # TypeScript build
```

```bash
npm run dev        # start the gateway with hot reload
npm run demo:e2e   # run the full whitelist -> SEP-8 approve -> issuance flow end to end
```

### Tests need a real Redis

The test suite runs against a real Redis 7 instance rather than a mock or
an emulated one, so it exercises the same commands (`HSET`, `XADD`,
`XRANGE`) production does. Start one with Docker:

```bash
docker run --rm -p 6379:6379 redis:7-alpine
```

or via WSL2 with `redis-server` installed. Point the test suite at it with:

```bash
TEST_REDIS_URL=redis://127.0.0.1:6379 npm run test
```

If `TEST_REDIS_URL` isn't set and no Redis is reachable, the test suite
fails loudly with instructions rather than skipping silently — there is no
"tests passed" result without a real Redis behind it.

## Branch and PR conventions

- Branch from `main`: `fix/issue-<number>-<short-slug>` or
  `feat/issue-<number>-<short-slug>`.
- Keep PRs scoped to a single issue. Reference the issue number in the PR
  description (`Closes #<number>`).
- PRs run the same CI as `main` (lint, format, test, build) — make sure
  they're green before requesting review.
- Follow the existing code style (TypeScript, one module per concern under
  `src/`, tests mirroring `src/` under `test/`).

## Picking up a Wave issue

1. Check the issue isn't already assigned or in progress on an open PR.
2. Comment on the issue to claim it before starting work.
3. Read the issue's **Scope** and **Acceptance criteria** sections closely
   — they define what "done" means and which files are expected to
   change. Stay within that scope; if you find you need to touch
   something outside it, say so in the issue before doing it.
4. Open a PR against `main` when ready, referencing the issue.

### Complexity tiers

Each Wave issue is labelled with a complexity tier reflecting rough
scope/effort, matching the point values used by the Wave programme:

| Label                          | Points | Rough scope                                                      |
| ------------------------------ | ------ | ---------------------------------------------------------------- |
| `complexity: trivial (100pts)` | 100    | Single file/module, no design decisions, low risk                |
| `complexity: medium (150pts)`  | 150    | A few files, some design judgement, moderate risk                |
| `complexity: high (200pts)`    | 200    | Cross-cutting or protocol-sensitive change, needs careful review |

### Security-sensitive issues

Issues touching the SEP-8 signing path, mint/issuer authority, or
authorisation logic (whitelist/KYC gating, trustline authorisation) are
labelled and called out in their issue body. These get an extra round of
maintainer review beyond normal CI before merge, because a mistake there
can mean an unauthorised mint or an authorisation bypass rather than just
a bug. If you're picking one of these up, expect review comments focused
specifically on the authorisation and signing logic, not just style.
