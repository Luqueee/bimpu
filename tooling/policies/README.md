# Architecture policies

The JSON files contain the proposed canonical rule thresholds, registered boundaries and exception records consumed by the architecture validator. Review changes with a maintainer; an exception is not authorized solely because it appears here. See the specification sections 12–19 for the governing requirements.

`policy.json` defines the package profiles and maximum permitted profile-level dependencies. `registry.json` assigns each workspace package and tool its profile, and assigns each first-level functional module to its owner with explicit allowed module edges. These allowlists default to deny and do not automatically register new boundaries. Package and module entry points are explicit; a pure re-export facade may have no functional modules.

All profiles require `package.json`, `tsconfig.json`, `README.md` and `src/index.ts`. Add tests, type tests, and public API reports when the package responsibilities require them; do not generate empty placeholders. Types, schemas and errors belong to the module that owns the corresponding behavior. New boundaries require maintainer review, registered ownership and dependency edges, followed by architecture and other applicable checks.

For cross-package imports through a package entry, module-level authorization is conservative: the importing module must allow every module registered to the target package. A facade with no own modules is governed by its package-level dependency edges. This can require additional approved edges for multi-module target packages; it does not infer a symbol's owning module through a barrel.
