# Bimpu

Bimpu is a TypeScript-first infrastructure testing toolkit. The [specification](docs/specification/BIMPU-SPECIFICATION.md) is the authoritative proposed baseline; the project is in Phase 0 and is not ready for publication.

## Development

Use Bun 1.3.14 and install dependencies with `bun install --frozen-lockfile`. Run `bun run verify:fast` for the checks currently wired into the repository. See the [foundation decision](docs/decisions/0001-engineering-foundation.md) and [Phase 0 plan](docs/decisions/0002-phase-zero-plan.md) for accepted decisions, acceptance criteria and the repository protection deviation. Package registry ownership, license and a broader runtime support matrix remain unconfirmed.

Pull requests use **squash and merge**. GitHub automatically deletes eligible source branches in this repository after merging; delete the source branch manually when GitHub cannot do so.

CI skips dependency installation and code checks only for an allowlist of documentation-only changes. Package READMEs, policy and specification changes, code, and mixed changes run the full checks; a weekly run does too. CI uses standard GitHub-hosted runners for this public repository.
