import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import type { CompileStage, FromWebview, ParticlePreview, PreviewState, ShownDiagnostic, ToWebview } from "./protocol";
import {
	FALLBACK_DRAW_FILE,
	FALLBACK_DRAW_SHADER,
	findParticleSetup,
	mapGlslLog,
	transpile,
	type Diagnostic,
	type LineMap,
	type ParticleSetup,
	type TranspileResult,
} from "./transpiler";

const DEBOUNCE_MS = 200;
const IMAGE_GLOB = "**/*.{png,jpg,jpeg,webp,gif,bmp}";
const IMAGE_EXCLUDE = "{**/node_modules/**,**/.godot/**,**/.git/**}";
const SCENE_GLOB = "**/*.{tscn,tres}";
const MIME: Record<string, string> = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".bmp": "image/bmp",
};

function findProjectRoot(file: string): string {
	let dir = path.dirname(file);
	for (;;) {
		if (fs.existsSync(path.join(dir, "project.godot"))) return dir;
		const parent = path.dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file))?.uri.fsPath ?? path.dirname(file);
}

/** Text of a file: the open editor buffer when there is one (unsaved edits included), else the disk. */
function readText(file: string): string | null {
	const open = vscode.workspace.textDocuments.find((d) => d.uri.scheme === "file" && d.uri.fsPath === file);
	if (open) return open.getText();
	try {
		return fs.readFileSync(file, "utf8");
	} catch {
		return null;
	}
}

function displayPath(file: string): string {
	return vscode.workspace.asRelativePath(file, false);
}

class Preview {
	readonly panel: vscode.WebviewPanel;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private version = 0;
	private last: TranspileResult | null = null;
	private lastDraw: TranspileResult | null = null;
	/** Cached scene lookup for a particles shader (undefined = not searched yet). */
	private setup: ParticleSetup | null | undefined;
	private choices: ParticlePreview["choices"] | undefined;
	includes = new Set<string>();
	private ready = false;

	constructor(
		readonly file: string,
		private readonly manager: PreviewManager,
	) {
		const outDir = vscode.Uri.joinPath(manager.context.extensionUri, "out");
		this.panel = vscode.window.createWebviewPanel(
			"gdshaderPreview",
			`Preview ${path.basename(file)}`,
			{ viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
			{ enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [outDir] },
		);
		this.panel.webview.html = this.html(this.panel.webview.asWebviewUri(vscode.Uri.joinPath(outDir, "webview.js")));
		this.panel.webview.onDidReceiveMessage((m: FromWebview) => this.onMessage(m));
		this.panel.onDidDispose(() => manager.disposed(this));
	}

	private html(script: vscode.Uri): string {
		const nonce = Array.from({ length: 32 }, () => Math.floor(Math.random() * 36).toString(36)).join("");
		const csp = [
			"default-src 'none'",
			`img-src ${this.panel.webview.cspSource} data: blob:`,
			`style-src ${this.panel.webview.cspSource} 'unsafe-inline'`,
			`script-src 'nonce-${nonce}'`,
		].join("; ");
		return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0"><title>GDShader Preview</title></head>
<body><script nonce="${nonce}" src="${script}"></script></body></html>`;
	}

	private get stateKey(): string {
		return `gdshaderPreview.state:${vscode.Uri.file(this.file).toString()}`;
	}

	private post(message: ToWebview) {
		void this.panel.webview.postMessage(message);
	}

	schedule() {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.update(), DEBOUNCE_MS);
	}

	invalidateScenes() {
		this.setup = undefined;
		this.choices = undefined;
	}

	async update() {
		if (!this.ready) return;
		const source = readText(this.file);
		if (source === null) {
			this.manager.setDiagnostics(this, [{ file: this.file, line: 1, severity: "error", message: "Can't read the shader file." }]);
			return;
		}
		const projectRoot = findProjectRoot(this.file);
		const result = transpile({ file: this.file, source, projectRoot, readFile: readText });
		const state = this.manager.context.workspaceState.get<PreviewState>(this.stateKey) ?? null;
		let particles: ParticlePreview | undefined;
		const includes = new Set(result.includes);
		if (result.shaderType === "particles" && !result.fatal) {
			particles = await this.particlePreview(projectRoot, state);
			if (particles.drawPath) {
				includes.add(particles.drawPath);
				particles.draw.includes.forEach((f) => includes.add(f));
			}
		}
		this.last = result;
		this.lastDraw = particles?.draw ?? null;
		this.includes = includes;
		this.version++;
		this.post({ type: "shader", version: this.version, fileName: path.basename(this.file), result, state, particles });
		this.report(this.transpileDiagnostics());
	}

	private transpileDiagnostics(): Diagnostic[] {
		return [...(this.last?.diagnostics ?? []), ...(this.lastDraw?.diagnostics ?? [])];
	}

	private async particlePreview(projectRoot: string, state: PreviewState | null): Promise<ParticlePreview> {
		const notes: string[] = [];
		if (this.setup === undefined) {
			const files = await vscode.workspace.findFiles(SCENE_GLOB, IMAGE_EXCLUDE, 5000);
			const res = "res://" + path.relative(projectRoot, this.file).split(path.sep).join("/");
			const candidates = files.map((f) => f.fsPath).filter((f) => readText(f)?.includes(res));
			this.setup = findParticleSetup(this.file, projectRoot, candidates, readText);
		}
		if (this.choices === undefined) {
			const files = await vscode.workspace.findFiles("**/*.gdshader", IMAGE_EXCLUDE, 5000);
			this.choices = files
				.map((f) => f.fsPath)
				.filter((f) => /\bshader_type\s+spatial\b/.test(readText(f) ?? ""))
				.map((f) => ({ path: f, label: displayPath(f) }))
				.sort((a, b) => a.label.localeCompare(b.label));
		}
		const setup = this.setup;
		if (setup) notes.push(`Emitter settings, draw pass and parameters from ${displayPath(setup.scene)} (${setup.node}).`);
		else notes.push("No scene uses this shader as a GPUParticles3D process_material; using GPUParticles3D defaults.");
		if (setup && !setup.drawMesh && setup.meshType) notes.push(`Draw pass mesh ${setup.meshType} isn't supported; drawing quads.`);
		if (setup && !setup.drawShader && setup.drawMaterialType) notes.push(`Draw pass material is a ${setup.drawMaterialType}, not a ShaderMaterial; using the fallback.`);

		const choice = state?.drawShader;
		let drawPath = choice === undefined ? (setup?.drawShader ?? null) : choice || null;
		let drawSource: ParticlePreview["drawSource"] = choice === undefined ? "scene" : "picked";
		let draw: TranspileResult | null = null;
		if (drawPath) {
			const text = readText(drawPath);
			if (text === null) notes.push(`Can't read draw shader ${displayPath(drawPath)}.`);
			else {
				draw = transpile({ file: drawPath, source: text, projectRoot, readFile: readText });
				if (draw.shaderType !== "spatial" || draw.fatal) {
					notes.push(`${displayPath(drawPath)} isn't a spatial shader; using the fallback.`);
					draw = null;
				}
			}
		}
		if (!draw) {
			drawPath = null;
			drawSource = "fallback";
			draw = transpile({ file: FALLBACK_DRAW_FILE, source: FALLBACK_DRAW_SHADER, projectRoot, readFile: () => null });
		}
		const drawMesh = setup?.drawMesh ?? { kind: "quad" as const, size: drawSource === "fallback" ? [0.15, 0.15] : [0.4, 0.4] };
		return { setup, drawPath, drawSource, draw, drawMesh, choices: this.choices, notes };
	}

	private report(diagnostics: Diagnostic[]) {
		this.manager.setDiagnostics(this, diagnostics);
		const items: ShownDiagnostic[] = diagnostics.map((d) => ({ ...d, file: displayPath(d.file) }));
		this.post({ type: "diagnostics", version: this.version, items });
	}

	private async onMessage(m: FromWebview) {
		switch (m.type) {
			case "ready":
				this.ready = true;
				void this.update();
				break;
			case "compiled": {
				if (m.version !== this.version || !this.last) return;
				const maps: Partial<Record<CompileStage, LineMap | undefined>> = {
					vertex: this.last.vertex?.lineMap,
					fragment: this.last.fragment?.lineMap,
					particles: this.last.particles?.lineMap,
					"draw-vertex": this.lastDraw?.vertex?.lineMap,
					"draw-fragment": this.lastDraw?.fragment?.lineMap,
				};
				const compile: Diagnostic[] = [];
				for (const { stage, log } of m.logs) {
					if (!log) continue;
					const fallbackFile = stage.startsWith("draw") && this.lastDraw ? this.lastDraw.vertex!.lineMap.find(Boolean)?.file ?? this.file : this.file;
					const map = maps[stage];
					if (map) compile.push(...mapGlslLog(log, map, fallbackFile, stage));
					else compile.push({ file: fallbackFile, line: 1, severity: "error", message: `${stage}: ${log.trim()}` });
				}
				this.report([...this.transpileDiagnostics(), ...compile]);
				break;
			}
			case "setDrawShader": {
				const current = this.manager.context.workspaceState.get<PreviewState>(this.stateKey);
				const next = { ...(current ?? {}), drawShader: m.path ?? undefined } as PreviewState;
				if (m.path === null) delete next.drawShader;
				await this.manager.context.workspaceState.update(this.stateKey, next);
				void this.update();
				break;
			}
			case "saveState":
				await this.manager.context.workspaceState.update(this.stateKey, m.state);
				break;
			case "pickImage": {
				const files = await vscode.workspace.findFiles(IMAGE_GLOB, IMAGE_EXCLUDE, 5000);
				const items = files
					.map((f) => ({ label: path.basename(f.fsPath), description: displayPath(f.fsPath), file: f.fsPath }))
					.sort((a, b) => a.description.localeCompare(b.description));
				const browse = { label: "$(folder-opened) Browse…", description: "", file: "" };
				const picked = await vscode.window.showQuickPick([browse, ...items], {
					placeHolder: `Texture for ${m.uniform}`,
					matchOnDescription: true,
				});
				let file = picked?.file;
				if (picked === browse) {
					const chosen = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { Images: Object.keys(MIME).map((e) => e.slice(1)) } });
					file = chosen?.[0]?.fsPath;
				}
				if (!file) {
					this.post({ type: "texturePicked", uniform: m.uniform, path: "" });
					return;
				}
				this.sendImage(file);
				this.post({ type: "texturePicked", uniform: m.uniform, path: file });
				break;
			}
			case "loadImage":
				this.sendImage(m.path);
				break;
		}
	}

	private sendImage(file: string) {
		try {
			const base64 = fs.readFileSync(file).toString("base64");
			this.post({ type: "image", path: file, label: displayPath(file), mime: MIME[path.extname(file).toLowerCase()] ?? "image/png", base64 });
		} catch {
			void vscode.window.showWarningMessage(`GDShader Preview: can't read image ${file}`);
		}
	}

	dispose() {
		clearTimeout(this.timer);
	}
}

class PreviewManager {
	private previews = new Map<string, Preview>();
	private diagnostics = new Map<Preview, Diagnostic[]>();
	private collection = vscode.languages.createDiagnosticCollection("gdshader-preview");

	constructor(readonly context: vscode.ExtensionContext) {
		context.subscriptions.push(this.collection);
		context.subscriptions.push(
			vscode.workspace.onDidChangeTextDocument((e) => this.changed(e.document.uri)),
			vscode.workspace.onDidOpenTextDocument((d) => this.changed(d.uri)),
			vscode.workspace.onDidCloseTextDocument((d) => this.changed(d.uri)),
		);
		const watcher = vscode.workspace.createFileSystemWatcher("**/*.{gdshader,gdshaderinc}");
		watcher.onDidChange((u) => this.changed(u));
		watcher.onDidCreate((u) => this.changed(u));
		watcher.onDidDelete((u) => this.changed(u));
		context.subscriptions.push(watcher);
		const scenes = vscode.workspace.createFileSystemWatcher(SCENE_GLOB);
		const rescan = () => {
			for (const p of this.previews.values()) {
				p.invalidateScenes();
				p.schedule();
			}
		};
		scenes.onDidChange(rescan);
		scenes.onDidCreate(rescan);
		scenes.onDidDelete(rescan);
		context.subscriptions.push(scenes);
	}

	open(uri: vscode.Uri) {
		const existing = this.previews.get(uri.fsPath);
		if (existing) {
			existing.panel.reveal(vscode.ViewColumn.Beside, true);
			return;
		}
		this.previews.set(uri.fsPath, new Preview(uri.fsPath, this));
	}

	private changed(uri: vscode.Uri) {
		if (uri.scheme !== "file") return;
		for (const p of this.previews.values()) if (p.file === uri.fsPath || p.includes.has(uri.fsPath)) p.schedule();
	}

	disposed(preview: Preview) {
		preview.dispose();
		this.previews.delete(preview.file);
		this.diagnostics.delete(preview);
		this.refresh();
	}

	setDiagnostics(preview: Preview, list: Diagnostic[]) {
		this.diagnostics.set(preview, list);
		this.refresh();
	}

	private refresh() {
		const byFile = new Map<string, vscode.Diagnostic[]>();
		const seen = new Set<string>();
		for (const list of this.diagnostics.values()) {
			for (const d of list) {
				if (d.file === FALLBACK_DRAW_FILE) continue;
				const key = `${d.file}:${d.line}:${d.message}`;
				if (seen.has(key)) continue;
				seen.add(key);
				const line = Math.max(0, d.line - 1);
				const diag = new vscode.Diagnostic(
					new vscode.Range(line, 0, line, 1000),
					d.message,
					d.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
				);
				diag.source = "gdshader-preview";
				byFile.set(d.file, [...(byFile.get(d.file) ?? []), diag]);
			}
		}
		this.collection.clear();
		for (const [file, list] of byFile) this.collection.set(vscode.Uri.file(file), list);
	}
}

export function activate(context: vscode.ExtensionContext) {
	const manager = new PreviewManager(context);
	context.subscriptions.push(
		vscode.commands.registerCommand("gdshaderPreview.openToSide", (uri?: vscode.Uri) => {
			const target = uri?.fsPath ? uri : vscode.window.activeTextEditor?.document.uri;
			if (!target || !target.fsPath.endsWith(".gdshader")) {
				void vscode.window.showInformationMessage("GDShader Preview: open a .gdshader file first.");
				return;
			}
			manager.open(target);
		}),
	);
}

export function deactivate() {}
