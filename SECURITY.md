# Security Policy

## Why this matters here specifically

This is a regulated asset issuance gateway: it holds (or is configured
with) the Stellar secret key that authorises trustlines and mints a
regulated asset, and it is the authorisation gate (SEP-8 `/approve`) that
decides whether a transaction moving that asset is allowed to go through.
A vulnerability here is not just "a bug" — depending on where it sits, it
could mean:

- An unauthorised mint or authorisation bypass (whitelist/KYC gating,
  trustline authorisation, SEP-8 approval logic)
- Exposure or misuse of the issuer/distributor secret key
- A way to forge or replay an approved transaction

Treat anything touching `src/sep8/`, `src/issuance/`, key loading/signing
paths, or the whitelist/KYC gating logic as security-sensitive.

## Reporting a vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Report privately by emailing **sola.awojobi00@gmail.com** with:

- A description of the vulnerability and its potential impact
- Steps to reproduce, or a proof of concept if you have one
- The affected file(s)/endpoint(s) if known

> Note: this contact address is provisional — flagged here for the
> maintainer to confirm or swap before this policy is treated as final.

## What to expect

- **Acknowledgement** within 5 business days of your report.
- **Initial assessment** (severity, affected scope) within 10 business
  days of acknowledgement.
- **Resolution timeline** communicated once the issue is triaged — fixes
  for issues affecting key handling, minting authority, or authorisation
  bypass are prioritised over other work.

We'll keep you updated as the issue is investigated and fixed, and credit
you in the fix's changelog/release notes if you'd like (or keep you
anonymous, your call).

## Scope

This policy covers the code in this repository. It does not cover the
security of the Stellar network itself, Horizon, or third-party KYC
providers a deployer might integrate in place of the mock KYC stub.

## Supported versions

This project is pre-1.0 and does not yet maintain multiple supported
release branches. Security fixes land on `main`.
