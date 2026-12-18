# Security

## Status

SMARK has **not had an external security audit**. What has been checked:

- The SLH-DSA implementation passes NIST's ACVP test vectors (key generation, signing and verification) and agrees with OpenSSL's SLH-DSA in both directions (`npm run test:pq`).
- Merkle proofs, seal chaining, tamper detection and the ML-KEM-768 + X25519 backups have tests.
- The Solidity contracts have tests (`npm run test:contracts`). They are **not deployed** anywhere yet.

Known limits:

- SLH-DSA signing in this code is not constant-time. Signing only happens on the SMARK server, never with user secrets.
- A seal proves what SMARK recorded, not that the upstream market price was correct.

Nothing in this repository is investment advice.

## Reporting a problem

If you find a security issue, please do not open a public issue. Send a direct message to [@smark_protocol on X](https://x.com/smark_protocol) and include:

- what is affected (website, API, verification tool, contracts)
- how to reproduce it
- what an attacker could do with it

We will reply, fix confirmed issues and credit you if you wish.

## The signing key

The only valid SMARK signing key is:

| Key id | SLH-DSA-SHAKE-128s public key |
|---|---|
| `pk_8ad6f140946d9a0c` | `fe0f9f94427ea223606dfe324289bb2bc7207d2e036acacdab4a07bbb1eee308` |

If this key ever changes, the change will be announced in this file and on X before seals with the new key appear.
