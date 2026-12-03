# @bimpu/contracts

Protocol contract types and declaration functions. The `http` module owns executable HTTP operation definitions and the portable HTTP representation. Manual contracts do not require the compiler.

Executable operations support GET, POST, PUT, PATCH and DELETE. Existing GET declarations with a flat `params` schema remain supported. Structured declarations use `input` with Standard Schemas for `path`, `query`, `headers`, and/or `body`; request schema outputs are wire values, not reverse codecs. A schema accepting `undefined` makes its location optional. A status-specific `responses` map may declare an empty response with `undefined` (for example, `{ 204: undefined }`).

Portable HTTP operations reference schema IDs for parameters and optional request bodies, and preserve parameter location and requiredness. The supported query array representation is form style with explode true.
