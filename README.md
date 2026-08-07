# reg-asset-issuance-gateway

[![CI](https://github.com/solaawojobi00-bit/reg-asset-issuance-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/solaawojobi00-bit/reg-asset-issuance-gateway/actions/workflows/ci.yml)

A SEP-8 compliant regulated asset issuance and redemption gateway for
Stellar. Combines a [SEP-8](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0008.md)
authorization server, an investor whitelist registry, and issuance
settlement in a single reference service — so RWA issuers on Stellar don't
have to assemble these pieces from scratch.

See [PRD.md](./PRD.md) for the problem and scope, and
[ARCHITECTURE.md](./ARCHITECTURE.md) for how it's built and how it
integrates with Stellar.

## Status

**Phase 1** is merged into `main`: a working, demonstrable core —
whitelist registry, KYC stub, SEP-8 `/approve`, trustline authorization,
and issuance (mint) — runnable end-to-end against Stellar testnet.

**Phase 2** (SEP-8 `/reject` and `/revise`, redemption flow, admin API, and
more) is tracked as GitHub issues on this repo, scoped for Stellar Wave
Program contributors.

## Contributing

This repo is open to [Stellar Wave Program](https://stellar.org) contributors.
See [CONTRIBUTING.md](./CONTRIBUTING.md) for dev setup, how to claim a Wave
issue, and the complexity tiers used to scope them.

## Requirements

- Node.js 20+
- A **Redis 7** server reachable at `REDIS_URL` for `npm run dev` (`npm
run demo:e2e` spins up its own in-memory Redis automatically — no
  separate install needed to try the demo). Windows doesn't run Redis
  natively — use Docker or WSL2:
  - Docker: `docker run --rm -p 6379:6379 redis:7-alpine`
  - WSL2: install a Linux distro and run `redis-server` inside it

## Setup

```bash
npm install
cp .env.example .env
```

### 1. Provision testnet accounts

```bash
npm run provision:testnet
```

This creates and funds a fresh issuer + distributor keypair on Stellar
testnet via Friendbot, and sets `AUTH_REQUIRED | AUTH_REVOCABLE` on the
issuer account. Copy the printed keys into `.env`.

### 2. Run the service

Requires a Redis instance at `REDIS_URL` (see `.env.example`).

```bash
npm run dev
```

### 3. Run the end-to-end demo

```bash
npm run demo:e2e
```

This is fully self-contained: it starts an in-memory Redis, boots the
gateway in-process, provisions a fresh investor account, walks it through
**whitelist → SEP-8 approve → issuance**, and prints every resulting
Stellar testnet transaction hash (with [stellar.expert](https://stellar.expert/explorer/testnet)
links) so the flow can be independently verified.

## API

| Endpoint                    | Description                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `GET /health`               | Liveness check                                                                          |
| `POST /whitelist`           | Add an investor (`{ publicKey, addedBy }`)                                              |
| `GET /whitelist/:publicKey` | Look up a whitelist entry                                                               |
| `GET /whitelist`            | List all whitelist entries                                                              |
| `POST /sep8/approve`        | SEP-8 approval endpoint (`{ tx }` — base64 XDR)                                         |
| `POST /issuance/mint`       | Authorize trustline + mint to an approved investor (`{ destinationPublicKey, amount }`) |

## Development

```bash
npm run lint
npm run test
npm run build
```

Tests run against a real Redis 7 instance — start one (e.g. `docker run
--rm -p 6379:6379 redis:7-alpine`) and set `TEST_REDIS_URL`. See
[CONTRIBUTING.md](./CONTRIBUTING.md#tests-need-a-real-redis) for details;
the suite fails loudly with setup instructions if `TEST_REDIS_URL` isn't
set rather than skipping.
