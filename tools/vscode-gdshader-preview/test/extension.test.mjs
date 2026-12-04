// Loads the bundled extension against a minimal stand-in for the `vscode` module and drives one preview
// through its message protocol. This checks the extension's wiring, not VS Code's UI.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { hasProject, projectRoot } from "./helpers.mjs";

const require = createRequire(import.meta.url);

function makeVscode() {
	const listeners = { change: [], open: [], close: [] };
	const panels = [];
	const diagnostics = new Map();
	const commands = new Map();
	const disposable = { dispose() {} };
	const event = (list) => (fn) => {
		list.push(fn);
		return disposable;
	};
	const Uri = {
		file: (p) => ({ scheme: "file", fsPath: p, path: p, toString: () => "file://" + p }),
		joinPath: (base, ...parts) => Uri.file(path.join(base.fsPath, ...parts)),
	};
	class Range {
		constructor(a, b, c, d) {
			Object.assign(this, { startLine: a, startChar: b, endLine: c, endChar: d });
		}
	}
	class Diagnostic {
		constructor(range, message, severity) {
			Object.assign(this, { range, message, severity });
		}
	}
	const vscode = {
		Uri,
		Range,
		Diagnostic,
		DiagnosticSeverity: { Error: 0, Warning: 1 },
		ViewColumn: { Beside: -2 },
		workspace: {
			textDocuments: [],
			onDidChangeTextDocument: event(listeners.change),
			onDidOpenTextDocument: event(listeners.open),
			onDidCloseTextDocument: event(listeners.close),
			createFileSystemWatcher: () => ({ onDidChange() {}, onDidCreate() {}, onDidDelete() {}, dispose() {} }),
			getWorkspaceFolder: () => undefined,
			asRelativePath: (p) => path.relative(projectRoot, p),
			findFiles: async (glob) =>
				glob.includes("tscn")
					? [Uri.file(path.join(projectRoot, "skills/rpg/rpg_rocket.tscn"))]
					: glob.includes("gdshader")
						? [Uri.file(path.join(projectRoot, "skills/rpg/rpg_smoke.gdshader")), Uri.file(path.join(projectRoot, "skills/rpg/rpg_rocket.gdshader"))]
						: [],
		},
		window: {
			activeTextEditor: undefined,
			showInformationMessage() {},
			showWarningMessage() {},
			createWebviewPanel(viewType, title) {
				const panel = {
					title,
					posted: [],
					receive: null,
					webview: {
						html: "",
						cspSource: "vscode-resource:",
						asWebviewUri: (u) => u,
						postMessage: async (m) => panel.posted.push(m),
						onDidReceiveMessage: (fn) => {
							panel.receive = fn;
							return disposable;
						},
					},
					onDidDispose: () => disposable,
					reveal() {},
				};
				panels.push(panel);
				return panel;
			},
		},
		languages: {
			createDiagnosticCollection: () => ({
				set: (uri, list) => diagnostics.set(uri.fsPath, list),
				clear: () => diagnostics.clear(),
				dispose() {},
			}),
		},
		commands: {
			registerCommand: (id, fn) => {
				commands.set(id, fn);
				return disposable;
			},
		},
	};
	return { vscode, listeners, panels, diagnostics, commands };
}

function loadExtension(stub) {
	const original = Module._resolveFilename;
	const originalLoad = Module._load;
	Module._load = function (request, ...rest) {
		if (request === "vscode") return stub;
		return originalLoad.call(this, request, ...rest);
	};
	try {
		const file = require.resolve("../out/extension.js");
		delete require.cache[file];
		return require(file);
	} finally {
		Module._resolveFilename = original;
		Module._load = originalLoad;
	}
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe("extension wiring", { skip: !hasProject && "project.godot not found" }, () => {
	it("opens a preview, sends the transpiled shader, maps compile errors to diagnostics, re-renders on edits", async () => {
		const env = makeVscode();
		const ext = loadExtension(env.vscode);
		const state = new Map();
		const context = {
			subscriptions: [],
			extensionUri: env.vscode.Uri.file(path.resolve(projectRoot, "tools/vscode-gdshader-preview")),
			workspaceState: { get: (k) => state.get(k), update: async (k, v) => state.set(k, v) },
		};
		ext.activate(context);

		const file = path.join(projectRoot, "assets/shaders/toon.gdshader");
		const include = path.join(projectRoot, "assets/shaders/toon_light.gdshaderinc");
		env.commands.get("gdshaderPreview.openToSide")(env.vscode.Uri.file(file));
		assert.equal(env.panels.length, 1);
		const panel = env.panels[0];
		assert.match(panel.webview.html, /Content-Security-Policy/);
		assert.match(panel.webview.html, /out\/webview\.js/);

		await panel.receive({ type: "ready" });
		await wait(20);
		const shader = panel.posted.find((m) => m.type === "shader");
		assert.ok(shader, "shader message posted");
		assert.equal(shader.result.ok, true);
		assert.equal(shader.result.shaderType, "spatial");
		assert.equal(shader.state, null);

		// a compile error inside the include's light() lands on the include file
		const lines = shader.result.fragment.code.split("\n");
		const glslLine = lines.findIndex((l) => l.includes("DIFFUSE_LIGHT +=")) + 1;
		await panel.receive({ type: "compiled", version: shader.version, logs: [{ stage: "fragment", log: `ERROR: 0:${glslLine}: 'x' : boom\n` }] });
		const onInclude = env.diagnostics.get(include);
		assert.equal(onInclude?.length, 1);
		assert.equal(onInclude[0].range.startLine, 7);
		const shown = panel.posted.filter((m) => m.type === "diagnostics").pop();
		assert.equal(shown.items[0].file, "assets/shaders/toon_light.gdshaderinc");

		// unsaved edits in the include's buffer re-transpile after the debounce
		const edited = fs.readFileSync(include, "utf8").replace("shade_softness", "shade_softness_edited");
		const doc = { uri: env.vscode.Uri.file(include), getText: () => edited };
		env.vscode.workspace.textDocuments.push(doc);
		env.listeners.change.forEach((fn) => fn({ document: doc }));
		await wait(350);
		const shaders = panel.posted.filter((m) => m.type === "shader");
		assert.equal(shaders.length, 2);
		assert.ok(shaders[1].result.uniforms.some((u) => u.name === "shade_softness_edited"));

		await panel.receive({ type: "saveState", state: { values: { albedo: { type: "vec3", value: [1, 0, 0] } } } });
		assert.equal(state.size, 1);
	});

	it("previews a particles shader with the scene's emitter, draw pass and parameters", async () => {
		const env = makeVscode();
		const ext = loadExtension(env.vscode);
		const state = new Map();
		ext.activate({ subscriptions: [], extensionUri: env.vscode.Uri.file(projectRoot), workspaceState: { get: (k) => state.get(k), update: async (k, v) => state.set(k, v) } });
		env.commands.get("gdshaderPreview.openToSide")(env.vscode.Uri.file(path.join(projectRoot, "skills/rpg/rpg_rocket.gdshader")));
		const panel = env.panels[0];
		await panel.receive({ type: "ready" });
		await wait(50);
		const shader = panel.posted.find((m) => m.type === "shader");
		assert.equal(shader.result.fatal, undefined);
		assert.ok(shader.result.particles);
		const pp = shader.particles;
		assert.equal(pp.drawSource, "scene");
		assert.equal(pp.drawPath, path.join(projectRoot, "skills/rpg/rpg_smoke.gdshader"));
		assert.equal(pp.setup.emitter.amount, 196);
		assert.deepEqual(pp.drawMesh, { kind: "quad", size: [0.4, 0.4] });
		assert.deepEqual(pp.choices.map((c) => c.label), ["skills/rpg/rpg_smoke.gdshader"]);
		assert.ok(pp.draw.vertex);

		// a compile error in the draw shader lands on rpg_smoke.gdshader
		const lines = pp.draw.fragment.code.split("\n");
		const at = lines.findIndex((l) => l.includes("float blend = max(fwidth(shape)")) + 1;
		await panel.receive({ type: "compiled", version: shader.version, logs: [{ stage: "draw-fragment", log: `ERROR: 0:${at}: 'x' : boom` }] });
		const smoke = env.diagnostics.get(path.join(projectRoot, "skills/rpg/rpg_smoke.gdshader"));
		assert.equal(smoke?.length, 1);

		// picking "none" falls back to the built-in quads
		await panel.receive({ type: "setDrawShader", path: "" });
		await wait(50);
		const next = panel.posted.filter((m) => m.type === "shader").pop();
		assert.equal(next.particles.drawSource, "fallback");
		assert.equal(next.particles.drawPath, null);
		assert.deepEqual(next.particles.drawMesh, { kind: "quad", size: [0.4, 0.4] });
	});
});
