# Architecture: reg-asset-issuance-gateway

## Tech stack

| Component              | Choice                                                                             | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language / runtime     | Node.js 20+ / TypeScript                                                           | Stellar's official SDK (`@stellar/stellar-sdk`) is JS/TS-first with the best-maintained docs and examples; TypeScript gives us static types over transaction-building code where mistakes are costly (wrong asset code, wrong signer) and over the SEP-8 request/response shapes.                                                                                                                                                                                                                                                                                                                                                                                                         |
| HTTP framework         | Express                                                                            | SEP-8 defines a small, plain HTTP/JSON contract (`POST /approve` etc.) — no need for a heavier framework. Express is the lowest-ceremony way to get there and is what most Stellar ecosystem SEP-8 reference snippets use, minimizing translation friction for readers.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Stellar SDK            | `@stellar/stellar-sdk`                                                             | Official SDK; handles transaction building/signing/XDR, talks to Horizon, and covers the Soroban RPC surface if/when this service needs contract calls beyond classic Stellar operations.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Horizon API            | `https://horizon-testnet.stellar.org` (testnet), configurable for mainnet          | SEP-8's approve/reject/revise flow and trustline `AUTH_REQUIRED`/`AUTH_REVOCABLE` enforcement are Horizon/classic-Stellar concepts, not Soroban contract calls — the regulated asset here is a classic Stellar asset with issuer-side authorization flags, which is the mechanism SEP-8 was designed around. Soroban is where "regulated asset" logic could later move into a contract (e.g. Wave Program style token contracts with authorization hooks); v1 keeps it on classic Stellar operations for simplicity and directness, exposed through Horizon.                                                                                                                              |
| Cache / registry store | Redis 7 (`ioredis`)                                                                | The whitelist and KYC-status lookups sit on the hot path of every SEP-8 `/approve` call — they need to answer in single-digit milliseconds. Redis gives us that without standing up a full relational database for what is fundamentally a keyed lookup + audit log. It also matches the deployment profile of a lightweight reference service that issuers can run without a DB team. Redis 7 is the minimum supported version — it's what CI runs against and what the data model below (`HSET`, `XADD`/`XRANGE`) requires; emulated/legacy Redis servers (e.g. Memurai's free tier, which reports `redis_version:3.0.503` and lacks multi-field `HSET` and Streams) are not supported. |
| Audit log store        | Redis Stream (`XADD`/`XRANGE`) for v1; designed to be swappable for Postgres later | Compliance audit logs eventually want durable, query-heavy storage, but v1's goal is a working reference, not a production audit pipeline — Redis keeps the stack to one moving part. A Stream is the right primitive for an ordered, append-only event log. The audit log is behind a repository interface so swapping the backing store doesn't touch calling code.                                                                                                                                                                                                                                                                                                                     |
| Testing                | Vitest                                                                             | Fast, TS-native, minimal config; matches the "reference implementation contributors can read in one sitting" goal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Lint / format          | ESLint + Prettier                                                                  | Standard, low-friction, CI-enforced.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## How this integrates with Stellar / Soroban / Horizon

### SEP-8 authorization server flow

1. A wallet or exchange builds a transaction that moves the regulated
   asset and POSTs it to this service's `/approve` endpoint (per the
   [SEP-8 spec](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0008.md)).
2. The service decodes the transaction XDR (via `@stellar/stellar-sdk`),
   inspects the operations to find the source/destination accounts and
   the asset involved.
3. It checks the destination account against the **whitelist registry**
   (Redis) and the **KYC status stub service**. If both pass, it
   _co-signs_ the transaction with the issuer's authorization signing key
   and returns the signed XDR with `"status": "success"`, per SEP-8.
4. If checks fail, it returns `"status": "rejected"` (Phase 1: minimal;
   Phase 2: structured rejection reason codes) or, in the future,
   `"status": "revised"` with a modified transaction.

### Trustline authorization

- The issuing account for the regulated asset is configured with the
  `AUTH_REQUIRED` and `AUTH_REVOCABLE` flags set (via
  `Operation.setOptions`). `AUTH_REQUIRED` means no account can hold the
  asset until the issuer explicitly authorizes its trustline;
  `AUTH_REVOCABLE` means the issuer can later revoke that authorization
  (used by the redemption/removal flow).
- Before minting, the service checks (and if needed, submits) an
  `Operation.setTrustLineFlags` call authorizing the destination
  account's trustline to the regulated asset. This is what actually
  enforces "only whitelisted wallets can hold this asset" at the protocol
  level — SEP-8 approval alone is advisory for the specific transaction;
  the trustline flag is what Horizon itself will refuse to move funds
  without.

### Issuance (mint)

- "Minting" a classic Stellar asset is a `Payment` operation from the
  issuing account to the destination, denominated in the regulated asset.
  The service builds this transaction, ensures the trustline
  authorization step above has happened first, signs with the issuer key,
  and submits to Horizon. The resulting transaction hash is the proof of
  issuance.

### Redemption

- A holder signals intent to redeem (burn/return) their holding.
- The service builds a transaction returning the asset to the issuing
  account (a payment back to the issuer, which for a Stellar asset
  effectively burns it from circulation since the issuer is the source of
  truth for the asset).
- The underlying value owed to the holder is settled via a **Claimable
  Balance** (`Operation.createClaimableBalance`) created by the
  issuer/distributor, claimable by the holder — this decouples "the
  regulated asset was returned" from "the payout was claimed," which
  matters for compliance (the payout can be gated/reviewed before the
  holder can claim it) and gives a clean on-chain settlement record.

### Soroban

- v1 does not use Soroban contracts — the regulated asset is a classic
  Stellar asset, and authorization is enforced via issuer account flags
  and trustline authorization, which is the SEP-8-native mechanism. This
  keeps the reference implementation focused and avoids requiring
  contributors to understand both SEP-8 _and_ a custom Soroban token
  contract to get value from the repo. A Soroban-contract-based
  regulated-asset variant is a plausible future direction, not v1 scope.

## Structure

```
src/
  config/           env loading, validation
  redis/             Redis client setup
  stellar/           Horizon client, keypair/tx helpers, network config
  whitelist/         whitelist data model, Redis repository, service
  kyc/               KYC status stub provider interface + mock impl
  sep8/              /approve (and later /reject, /revise) route + logic
  issuance/          trustline authorization + mint transaction builder
  audit/             audit log repository + service
  admin/             issuer admin API routes (Phase 2+)
  app.ts             Express app wiring
  server.ts          entrypoint
scripts/
  provision-testnet-accounts.ts   creates + funds issuer/distributor keys
  demo-e2e.ts                     runs the full whitelist -> approve -> mint flow
test/
  ...                mirrors src/, one test file per module
```

## Data model

### Whitelist entry (Redis)

Stored as a Redis hash at key `whitelist:{publicKey}`:

| Field       | Type                                  | Notes                                                  |
| ----------- | ------------------------------------- | ------------------------------------------------------ |
| `publicKey` | string                                | Stellar account public key (G...), also the key suffix |
| `kycStatus` | `pending` \| `approved` \| `rejected` | Mirrors the KYC stub's last known status               |
| `addedAt`   | ISO8601 string                        | When the entry was created                             |
| `addedBy`   | string                                | Admin identifier that created the entry                |
| `updatedAt` | ISO8601 string                        | Last mutation timestamp                                |

A secondary set `whitelist:index` (Redis Set of public keys) supports
listing all whitelisted accounts without a `KEYS` scan.

### Audit log entry (Redis Stream)

Each event is appended with `XADD` to a Redis Stream at `audit:events`
(configurable via `AUDIT_STREAM_KEY`), one field per property below, and
read back in order with `XRANGE audit:events - +`:

| Field       | Type                                                                             | Notes                                                                      |
| ----------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `type`      | `whitelist_add` \| `sep8_approve` \| `sep8_reject` \| `issuance` \| `redemption` | Event kind                                                                 |
| `actor`     | string                                                                           | Public key or admin identity that triggered the event                      |
| `subject`   | string                                                                           | Public key the event is about (may equal `actor`)                          |
| `outcome`   | `success` \| `failure`                                                           | Result                                                                     |
| `detail`    | object, JSON-encoded as a string field                                           | Event-specific payload (e.g. tx hash, rejection reason)                    |
| `timestamp` | ISO8601 string                                                                   | When it happened (application-assigned; distinct from the Stream entry ID) |

A Stream is the right primitive for an ordered, append-only compliance
log — entries can't be mutated in place, and it's ready for consumer
groups if audit processing ever needs to move off the request path (v1
doesn't need that; `AuditRepository` is the only thing that would
change). Requires Redis 5.0+ for `XADD`/`XRANGE`; this repo targets
Redis 7 (see the tech stack table above).
