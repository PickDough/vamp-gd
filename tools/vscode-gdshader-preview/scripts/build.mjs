import { build } from "esbuild";

const common = { bundle: true, sourcemap: false, logLevel: "warning", target: "es2022" };

await Promise.all([
	build({ ...common, entryPoints: ["src/extension.ts"], outfile: "out/extension.js", platform: "node", format: "cjs", external: ["vscode"] }),
	build({ ...common, entryPoints: ["src/webview/main.ts"], outfile: "out/webview.js", platform: "browser", format: "iife" }),
	build({ ...common, entryPoints: ["src/transpiler/index.ts"], outfile: "out/transpiler.cjs", platform: "node", format: "cjs" }),
]);
