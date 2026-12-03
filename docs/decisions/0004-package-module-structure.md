# 0004 — Package and module structure

Status: module ownership and initial dependency direction approved by the maintainer; migration subject to verification and review.

Every workspace package and internal tool has a registered profile. All use a package-level `src/index.ts` explicit barrel and registered functional modules with explicit entries; re-export-only facades need no artificial module. Profiles define admissible workspace dependencies, with actual package and module edges separately registered and denied by default. Tests and type tests mirror the corresponding module where applicable. Registrations and API reports require maintainer review; scaffolding proposes but does not approve boundaries.

The initial responsibilities are: core `project`; contracts `http`; HTTP adapter `client`, `request`, `response`, and shared request/response `validation`; compiler `documents`, `schemas`, `openapi`, and `generation`; architecture tooling `validation`; distribution tooling `workspaces`, `build`, `api`, and `consumer`; scaffold tooling `proposal`. The architecture tool's nested `registry` owns configuration and ownership validation, while `project-rules` owns repository configuration and CI-scope rules. HTTP status errors belong to `client`, response parsing errors to `response`, and the validation error shared by request and response to `validation`.

Reserved names are defined in the specification. Dependency ownership and semantic cohesion still require human review: a structural checker cannot determine whether a module is artificially fragmented or a type has the correct owner. Profile-specific tests and API reports are required when relevant rather than generated as empty placeholders. Approved baselines are not automatically updated by this migration.
