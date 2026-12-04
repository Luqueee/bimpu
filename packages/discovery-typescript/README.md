# @bimpu/discovery-typescript

Static TypeScript and JavaScript framework adapters. Express starts in `src/frameworks/express/`; it follows literal POST registrations and a supported handler subset without importing or executing the application. An unproven request body is an import error.

Express reconoce `const express = require('express')` de nivel superior cuando `require` no está sombreado, y las respuestas `res.json({...})` con estado implícito 200, también en funciones de expresión. En propiedades explícitas admite `Date.now()` como número solo si `Date` no está sombreado; otras llamadas no prueban su esquema. Las respuestas anticipadas siguen debiendo demostrar un estado de error.
