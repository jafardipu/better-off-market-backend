// Node.js 25+ removed `buffer.SlowBuffer`. buffer-equal-constant-time (pulled
// in by jsonwebtoken and firebase-admin through jws -> jwa; no fixed release
// exists, the latest jwa still depends on it) reads `SlowBuffer.prototype` as
// soon as it loads, so on Node 26 the app crashed at boot with
// "Cannot read properties of undefined (reading 'prototype')".
//
// Aliasing it to Buffer is safe: that library only reads
// SlowBuffer.prototype.equal at load (install()/restore(), which would write
// it, are never called). On Node versions that still have SlowBuffer this
// does nothing.
//
// Must be the FIRST import of every entry point (src/server.ts, src/seed.ts),
// before anything that loads jsonwebtoken or firebase-admin.
// `import x = require()` (not `import * as`) so this mutates Node's real
// buffer module, not an interop copy.
import buffer = require('buffer');

const nodeBuffer = buffer as unknown as { SlowBuffer?: unknown; Buffer: unknown };
if (!nodeBuffer.SlowBuffer) {
  nodeBuffer.SlowBuffer = nodeBuffer.Buffer;
}
