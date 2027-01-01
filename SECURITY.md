# Security policy for PulseBoard

This repository is intended for source review and isolated demonstrations. Run it on loopback. Never expose the demo server or its sample accounts to the internet. Use only local, synthetic fixtures. Do not paste credentials or real records into issues, logs, screenshots or pull requests. Keep local settings and generated data out of Git.

## Trust boundary

The identity selector is local and intentionally allows switching between fictional profiles. Never expose it to the internet. The front Worker checks membership, session expiration and Origin before routing a socket to a board. The room uses a trusted attachment created by the Worker. Owner-only exports are scoped again before download. Pending edits live in tab storage and should contain fictional data only.

## Reporting

Report concerns privately to the repository owner through an established private channel. If GitHub private vulnerability reporting is available, use it. Include the affected commit, expected and observed behavior, and a minimal synthetic regression case. Do not test anyone else’s service. If credentials are ever disclosed, notify their owner privately and arrange revocation before any cleanup.

Only the current development branch is maintained. Review security advisories and rerun negative cases before any release.
