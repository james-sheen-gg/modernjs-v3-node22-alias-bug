# 🐞 Bug Report: Node 22+ fails to resolve tsconfig `paths` aliases in `server/modern.server.ts`

## Summary

On **Node.js 22+**, `modern dev` and `modern start` crash when `server/modern.server.ts` imports modules using TypeScript path aliases defined in `tsconfig.json` (e.g. `@/*`, `@shared/*`).

This appears to be caused by Node 22’s native TypeScript handling taking precedence over the runtime hooks Modern.js relies on for alias resolution.

---

## Environment

- Modern.js: v3.0.2
- Node.js: 22.x
- Package manager: pnpm
- OS: macOS

```
  System:
    OS: macOS 26.3
    CPU: (12) arm64 Apple M2 Pro
    Memory: 359.73 MB / 32.00 GB
    Shell: 5.9 - /bin/zsh
  Browsers:
    Brave Browser: 145.1.87.188
    Chrome: 145.0.7632.109
    Edge: 145.0.3800.58
    Safari: 26.3
  npmPackages:
    @modern-js/app-tools: 3.0.2 => 3.0.2
    @modern-js/runtime: 3.0.2 => 3.0.2
    @modern-js/tsconfig: 3.0.2 => 3.0.2
```

---

## Default Modern.js tsconfig

The default Modern.js `tsconfig.json` includes path aliases:

**Note:** To ensure `server/modern.server.ts` is included, add `"server"` to the `include` array in `tsconfig.json`:

```json
{
	"compilerOptions": {
		"baseUrl": "./",
		"paths": {
			"@/*": ["./src/*"],
			"@shared/*": ["./shared/*"]
		}
	},
	"include": ["src", "shared", "config", "modern.config.ts", "server"]
}
```

```json
{
	"compilerOptions": {
		"baseUrl": "./",
		"paths": {
			"@/*": ["./src/*"],
			"@shared/*": ["./shared/*"]
		}
	},
	"include": ["src", "shared", "config", "modern.config.ts"]
}
```

These aliases work correctly in bundled client/server code.

---

## Reproduction

### Steps

1. Use Node.js 22+
2. Create a new Modern.js v3 app (default template)
3. Ensure the default aliases (`@/*`, `@shared/*`) are present
4. Create a file in `shared/`, e.g. `shared/repro.ts`

5. Create `shared/repro.ts`:

```ts
// shared/repro.ts
export const value = "alias test";
```

6. Import it from `server/modern.server.ts`:

```ts
// server/modern.server.ts
import { value } from "@shared/repro";
console.log(value);
```

7. Run:

```bash
pnpm dev
```

### Actual Result

The dev server crashes with:

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@shared/repro' imported from .../server/modern.server.ts
    at packageResolve (node:internal/modules/esm/resolve:...)
    at ModuleLoader.importSyncForRequire (node:internal/modules/esm/loader:...)
    at loadESMFromCJS (node:internal/modules/cjs/loader:...)
    ...
```

The stack trace indicates Node ESM resolution is being used for the runtime-loaded `.ts` file.

### Expected Result

`modern dev` and `modern start` should resolve TypeScript `paths` aliases at runtime for `server/modern.server.ts` and its imports, consistent with the default Modern.js TypeScript configuration.

---

## Root Cause (Suspected)

Node.js 22 introduced native TypeScript "strip types" support.

When Node encounters a `.ts` file, it may handle parsing internally rather than deferring to `require` hooks. As a result:

- `ts-node` hooks are bypassed
- `tsconfig-paths` is not applied
- Runtime alias resolution fails

This behaviour differs from Node < 22, where runtime alias resolution worked as expected.

---

## Workaround Implemented

We were able to restore correct behaviour by:

1. **Disabling Node 22’s native TypeScript handling** (so `.ts` does not bypass runtime hooks):

```bash
--no-experimental-strip-types
```

2. **Preloading a small runtime loader** that:
   - Registers `ts-node` (transpile-only) for server runtime TS loading
   - Registers `tsconfig-paths` to apply `tsconfig.json` path aliases (`@/*`, `@shared/*`) at runtime

### package.json scripts

```json
{
	"scripts": {
		"dev": "NODE_OPTIONS='--no-experimental-strip-types --import ./server/register-server-loader.mjs' modern dev",
		"start": "NODE_OPTIONS='--no-experimental-strip-types --import ./server/register-server-loader.mjs' modern start"
	}
}
```

### Example preload script: `server/register-server-loader.mjs`

```js
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const projectRoot = process.cwd();

// Allow override via env vars for flexibility in different repos
const serverTsconfig = path.resolve(
	projectRoot,
	process.env.SERVER_TSCONFIG || "server/tsconfig.server.json",
);

// 1) Ensure runtime can load/transpile TS via require hooks
require("ts-node").register({
	transpileOnly: true,
	project: serverTsconfig,
	scope: false,
	files: true,
});

// 2) Apply tsconfig `paths` aliases at runtime
const rootTsconfigPath = path.resolve(
	projectRoot,
	process.env.ROOT_TSCONFIG || "tsconfig.json",
);

const rootTsconfig = JSON.parse(readFileSync(rootTsconfigPath, "utf-8"));
const paths = rootTsconfig.compilerOptions?.paths ?? {};
const baseUrl = path.resolve(
	projectRoot,
	rootTsconfig.compilerOptions?.baseUrl ?? ".",
);

require("tsconfig-paths").register({ baseUrl, paths });
```

With this configuration, runtime alias resolution works again on Node 22+.

However, this requires custom preload logic and Node flags, which ideally should not be necessary for standard Modern.js usage.

With this configuration, runtime alias resolution works again on Node 22+.

However, this requires custom preload logic and Node flags, which ideally should not be necessary for standard Modern.js usage.

---

## Notes

- This affects both `modern dev` and `modern start`.
- Production bundles that do not rely on runtime loading of `server/modern.server.ts` may not be affected.
- The issue only occurs on Node 22+.

---

## Suggested Direction

Potential solutions may include:

- Detecting Node 22+ and disabling native strip-types handling internally
- Switching to an ESM-compatible alias resolution strategy
- Avoiding reliance on `ts-node` require hooks for runtime server config loading

The current implementation assumes pre-Node-22 behaviour.

---

## Reproduction Repository

(Reproduction repo link to be added here.)
