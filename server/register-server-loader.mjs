import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const projectRoot = process.cwd();
const serverTsconfig = path.resolve(
	projectRoot,
	process.env.SERVER_TSCONFIG || "server/tsconfig.server.json",
);

const tsNode = require("ts-node");
tsNode.register({
	transpileOnly: true,
	project: serverTsconfig,
	scope: false,
	files: true,
});

const rootTsconfig = JSON.parse(
	readFileSync(
		path.resolve(projectRoot, process.env.ROOT_TSCONFIG || "tsconfig.json"),
		"utf-8",
	),
);
const paths = rootTsconfig.compilerOptions?.paths ?? {};
const baseUrl = path.resolve(
	projectRoot,
	rootTsconfig.compilerOptions?.baseUrl ?? ".",
);

const tsconfigPaths = require("tsconfig-paths");
tsconfigPaths.register({ baseUrl, paths });
