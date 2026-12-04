# @luqu/discovery-ts

Static TypeScript and JavaScript framework adapters. Express starts in `src/frameworks/express/`; it follows static GET, POST, PUT, PATCH and DELETE registrations without importing or executing the application. The selected method defaults to POST, and the selected path uses the registered `:parameter` syntax. Unsupported routes and unproven request or response schemas are import errors.

Query inference supports constant field bindings or object destructuring followed by early string guards. Optional strings use `value !== undefined && typeof value !== 'string'`; string arrays require an early `!Array.isArray(value) || !value.every(item => typeof item === 'string')` guard. Dynamic keys, spreads, passing the query object and unproven values are rejected. GET and DELETE cannot read a request body.

Express reconoce `const express = require('express')` de nivel superior cuando `require` no está sombreado, y las respuestas `res.json({...})` con estado implícito 200, también en funciones de expresión. En propiedades explícitas admite `Date.now()` como número solo si `Date` no está sombreado; otras llamadas no prueban su esquema. Las respuestas anticipadas siguen debiendo demostrar un estado de error.

Fastify discovery reads declared JSON schemas without executing handlers. Configure an `operations` array with an id, source path and optional method (default POST). Literal shorthand routes and `route()` registrations are supported, as are local plugins registered with an optional literal prefix. A numeric 2xx response schema is required. Hooks, shared schemas, third-party plugins, dynamic routes and routing or serialization options are rejected rather than inferred.
