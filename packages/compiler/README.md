# @bimpu/compiler

Optional OpenAPI import and generated-client tooling. Manual HTTP contracts and raw HTTP execution do not require this package. The initial vertical slice supports only its documented subset and rejects unsupported features; see ADR 0003. Public API and distribution artifacts require maintainer review.

The internal compilation interface composes typed importers and generators without a global registry. OpenAPI produces the portable HTTP contract; the HTTP generator consumes that contract rather than the source document. JSON Schema graph processing and filesystem artifact ownership are separate modules. Generators produce in-memory files; ownership checks, writes and non-mutating drift checks belong to the artifact module.

The existing Promise APIs remain the public interface. Internal Effect adapters expose typed errors and preserve their causes. The importer can obtain document sessions through `DocumentService` and `DocumentLive`; the underlying parser and generator operations do not currently support cooperative cancellation. Artifact filesystem operations are composed with Effect behind Promise boundaries. See ADR 0005 for the approved direction and limitations.
