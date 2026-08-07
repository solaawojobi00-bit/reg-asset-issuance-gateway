# PRD: reg-asset-issuance-gateway

## Problem

Issuers who want to put a regulated real-world asset (RWA) — a tokenized
bond, a fractionalized real-estate share, an invoice, a fund unit — on
Stellar need more than "create an asset." Regulated assets require:

- **Investor gating.** Only KYC/AML-cleared, whitelisted wallets may ever
  hold the asset — not just at issuance, but for every transfer.
- **SEP-8 compliance.** Stellar's [SEP-8](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0008.md)
  standard defines how an asset issuer runs an authorization server that
  approves, rejects, or revises transactions involving a regulated asset,
  and how `AUTH_REQUIRED` / `AUTH_REVOCABLE` flags on the issuing account
  enforce this at the protocol level.
- **Auditable redemption.** Regulated asset programs need a clean way for
  a holder to redeem (burn/return) their asset for the underlying value,
  settled in a way that's provable on-chain.
- **A paper trail.** Every approval, rejection, mint, and redemption needs
  to be logged for compliance review.

Today, issuers wanting to do this on Stellar have to assemble a SEP-8 auth
server, a whitelist store, an issuance pipeline, and a redemption flow
themselves, with no single reference implementation showing how the pieces
fit together. `reg-asset-issuance-gateway` is that reference implementation.

## Target users

1. **RWA issuers building on Stellar** — teams tokenizing bonds, real
   estate shares, invoices, or similar instruments who need a working
   SEP-8 authorization + redemption backend they can adapt, not a spec
   they have to implement from scratch.
2. **Soroban developers** who need a concrete, runnable example of a
   regulated asset flow — issuance, whitelist authorization, redemption —
   to learn from or extend.

## Goals

- Provide a single service that combines the SEP-8 authorization server,
  an investor whitelist registry, and issuance/redemption settlement.
- Be genuinely runnable against Stellar testnet, not a mock — every core
  flow should produce a real, verifiable transaction hash.
- Be readable and well-scoped enough that a new contributor (e.g. a
  Stellar Wave Program contributor picking up a Phase 2 issue) can
  understand the whole system in one sitting.

## Non-goals (out of scope for v1)

- **Real KYC provider integration.** The KYC status service is a stub
  with a mock provider interface (`approve` / `reject` / `pending`
  responses driven by config, not a real KYC vendor). Swapping in a real
  provider is a Phase 2+ concern and is explicitly designed to be
  pluggable, not built.
- **Multi-asset support.** v1 supports exactly one regulated asset per
  deployment (one issuer, one asset code). Running multiple regulated
  assets from a single gateway instance is out of scope.
- **Frontend / UI.** This is a backend service. All interaction is via
  API (SEP-8 endpoints + issuer admin API) or scripts. No web UI.

## Core scope (v1 — Phase 1 candidates + Phase 2 backlog)

1. **SEP-8 authorization server**
   - `POST /approve` — validates the transaction, checks the source
     account against the whitelist and KYC status, and returns a
     signed, approved transaction envelope per SEP-8.
   - `POST /reject` — returns a structured rejection with an error code
     (Phase 2).
   - `POST /revise` — conditional approval flow for transactions that
     need modification before approval (Phase 2).
2. **Investor whitelist registry**
   - Data model for an investor entry: public key, KYC status, added-at,
     added-by, status history.
   - CRUD: add, query by public key, list (Phase 2: pagination/filters),
     revoke (Phase 2).
3. **KYC status stub service**
   - Mock provider interface returning a KYC status
     (`approved` / `pending` / `rejected`) per investor, structured so a
     real KYC vendor integration can be dropped in later without
     changing callers.
4. **Issuance flow**
   - Verify the destination wallet is whitelisted and KYC-approved.
   - Verify/establish trustline authorization for the regulated asset.
   - Build, sign, and submit a mint (payment from issuer) transaction to
     the approved wallet.
5. **Redemption flow**
   - Holder requests redemption of their regulated asset holding.
   - Asset is burned/returned to the issuer.
   - Underlying value is settled via a Stellar Claimable Balance (Phase 2
     for the full queue/status-tracking machinery; core burn/return +
     claimable balance creation may land in Phase 1 if time allows).
6. **Compliance audit log**
   - Every approve/reject/mint/redemption event is recorded with actor,
     timestamp, and outcome, queryable for compliance review.
7. **Issuer admin API**
   - Endpoints for the issuer to inspect whitelist state and redemption
     requests, and to manually revoke an investor (Phase 2).

## Success criteria for v1

- An investor can be added to the whitelist, receive SEP-8 approval, and
  receive a minted regulated asset in their testnet wallet — with a real
  Horizon testnet transaction hash as proof at every step.
- Every approval and issuance event appears in the audit log.
- The service passes CI (lint, test, build) on every push.
