# 0002 — Phase 0 implementation plan

Status: Accepted by the maintainer, with the repository protection deviation in ADR 0001.

## Context and decision

Implement the engineering foundation and one manual HTTP proof, without compiler, managed infrastructure or later-phase adapters. The specification remains authoritative. Establish and validate the pinned toolchain and canonical dependency policy before treating the foundation as complete.

## Acceptance criteria

1. A clean checkout installs with `bun install --frozen-lockfile`; strict TypeScript and real formatting, lint, architecture and test commands run under `verify:fast`.
2. Known-good architecture fixtures pass. Negative fixtures independently fail for structural and size limits, private and self-barrel imports, wildcard exports, undeclared dependencies, type errors, cycles and suppressions, including type and dynamic edges, aliases and symlinks. Diagnostics identify the violated rule and location.
3. Raw and manually typed HTTP GET work without compiler, browser or Docker dependencies. Type inference, Standard Schema validation failures, cancellation and errors are exercised, including a real non-TypeScript producer.
4. Built tarballs install in a clean consumer and resolve their public ESM and declaration entries. Record a cold-import baseline and tested runtimes without claiming untested support.
5. CI runs frozen installation and all applicable fast checks with least privileges, pinned actions and a stable required aggregate. Maintainers verify actual branch protection and review the proposed policy, package boundaries and public APIs.

## Alternatives and consequences

Deferring enforcement risks locking in unauthorized boundaries; implementing later-phase abstractions would obscure the first useful proof. No passing placeholder may stand in for an unimplemented requirement. Failures or unverified protections block the Phase 0 gate and must be reported.
