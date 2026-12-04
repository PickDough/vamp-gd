import type { CompileStage, EmitterState, FromWebview, ParticlePreview, PreviewState, ShownDiagnostic, TextureChoice, ToWebview } from "../protocol";
import type { ParamValue } from "../transpiler/scene";
import type { TranspileResult, UniformInfo } from "../transpiler/types";
import { componentCount, uniformInitialValue } from "../transpiler/values";
import { Renderer, type EmitterSettings } from "./renderer";
import { PROCEDURAL_LABELS, type ProceduralKind } from "./textures";

declare function acquireVsCodeApi(): { postMessage(message: FromWebview): void };

const vscode = acquireVsCodeApi();
const post = (m: FromWebview) => vscode.postMessage(m);

const MESH_CAMERA = { yaw: 0.5, pitch: 0.35, distance: 2.6 };
/** Particles: from the side and further out, so a plume along +Z reads as a trail. */
const PARTICLE_CAMERA = { yaw: 1.25, pitch: 0.3, distance: 4 };
let DEFAULT_CAMERA = MESH_CAMERA;

function defaultState(): PreviewState {
	return { values: {}, textures: {}, instanceCustom: [0, 0, 0, 0], mesh: "quad", background: "dark", playing: true };
}

const STYLE = `
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; }
body { display: flex; flex-direction: column; color: var(--vscode-foreground); background: var(--vscode-editor-background);
	font-family: var(--vscode-font-family); font-size: var(--vscode-font-size, 13px); }
#toolbar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 6px 8px;
	border-bottom: 1px solid var(--vscode-panel-border, #444); }
#toolbar label { display: inline-flex; gap: 4px; align-items: center; }
#time { font-variant-numeric: tabular-nums; min-width: 5.5em; opacity: 0.8; }
#stage { position: relative; flex: 0 0 55%; min-height: 120px; }
#view { width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
#view:active { cursor: grabbing; }
#message { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; padding: 24px;
	text-align: center; background: var(--vscode-editor-background); }
#overlay { position: absolute; left: 0; right: 0; bottom: 0; max-height: 50%; overflow: auto; display: none; padding: 6px 8px;
	background: color-mix(in srgb, var(--vscode-editor-background) 88%, transparent); font-family: var(--vscode-editor-font-family, monospace);
	font-size: 12px; white-space: pre-wrap; }
#overlay .error { color: var(--vscode-errorForeground, #f48771); }
#overlay .warning { color: var(--vscode-editorWarning-foreground, #cca700); }
#splitter { flex: 0 0 5px; cursor: row-resize; background: var(--vscode-panel-border, #444); }
#panel { flex: 1 1 auto; overflow: auto; padding: 4px 8px 16px; }
details { margin: 4px 0; }
summary { cursor: pointer; font-weight: 600; padding: 3px 0; }
.row { display: grid; grid-template-columns: minmax(90px, 38%) 1fr; gap: 6px; align-items: center; padding: 2px 0; }
.row > .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row .tag { font-size: 10px; opacity: 0.65; margin-left: 4px; }
.controls { display: flex; gap: 4px; align-items: center; min-width: 0; flex-wrap: wrap; }
.controls input[type=range] { flex: 1 1 80px; min-width: 60px; }
.controls input[type=number] { width: 5.5em; flex: 0 1 auto; }
.controls select { max-width: 100%; }
input, select, button { color: var(--vscode-input-foreground); background: var(--vscode-input-background);
	border: 1px solid var(--vscode-input-border, var(--vscode-panel-border, #555)); border-radius: 2px; font: inherit; padding: 1px 4px; }
button { cursor: pointer; background: var(--vscode-button-secondaryBackground, var(--vscode-input-background));
	color: var(--vscode-button-secondaryForeground, var(--vscode-foreground)); }
input[type=color] { padding: 0; width: 36px; height: 20px; }
input[type=range] { padding: 0; }
.path { font-size: 11px; opacity: 0.75; word-break: break-all; }
.empty { opacity: 0.6; padding: 6px 0; }
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
	const e = document.createElement(tag);
	Object.assign(e, props);
	for (const c of children) e.append(c);
	return e;
}

function option(value: string, label: string) {
	return el("option", { value, textContent: label });
}

// ---- DOM ----
document.head.append(el("style", { textContent: STYLE }));
const meshSelect = el("select", {}, option("quad", "Quad"), option("plane", "Plane"), option("sphere", "Sphere"), option("cube", "Cube"));
const canvasSelect = el("select", {}, option("sprite", "Sprite"), option("fullscreen", "Full panel"));
const bgSelect = el("select", {}, option("dark", "Dark"), option("light", "Light"), option("checker", "Checker"));
const playButton = el("button", { title: "Play / pause TIME" });
const timeLabel = el("span", { id: "time" });
const rewindButton = el("button", { textContent: "⏮", title: "Reset TIME to 0" });
const resetButton = el("button", { textContent: "Reset values", title: "Reset every uniform and INSTANCE_CUSTOM to its default" });
const cameraButton = el("button", { textContent: "Reset view", title: "Reset camera / zoom (or double-click the view)" });
const meshLabel = el("label", {}, "Mesh", meshSelect);
const canvasLabel = el("label", {}, "Draw", canvasSelect);
const toolbar = el(
	"div",
	{ id: "toolbar" },
	meshLabel,
	canvasLabel,
	el("label", {}, "Background", bgSelect),
	playButton,
	rewindButton,
	timeLabel,
	cameraButton,
	resetButton,
);
const canvas = el("canvas", { id: "view" });
const overlay = el("div", { id: "overlay" });
const message = el("div", { id: "message" });
const stage = el("div", { id: "stage" }, canvas, overlay, message);
const splitter = el("div", { id: "splitter" });
const panel = el("div", { id: "panel" });
document.body.append(toolbar, stage, splitter, panel);

let renderer: Renderer | null = null;
try {
	renderer = new Renderer(canvas);
} catch (e) {
	message.textContent = String(e instanceof Error ? e.message : e);
	message.style.display = "flex";
}

// ---- state ----
let state: PreviewState = defaultState();
let stateLoaded = false;
let result: TranspileResult | null = null;
let version = 0;
let uniformSignature = "";
let time = 0;
let camera = { ...DEFAULT_CAMERA };
let spriteScale = 1;
const values: Record<string, number[]> = {};
const pendingImages = new Set<string>();
const imageLabels = new Map<string, string>();
const textureRefreshers = new Map<string, () => void>();

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function saveState() {
	clearTimeout(saveTimer);
	saveTimer = setTimeout(() => post({ type: "saveState", state }), 300);
}

/** Uniforms of one shader in the panel: the previewed shader (prefix "") or a particle draw shader ("draw:"). */
interface UniformSet {
	prefix: string;
	/** shader_parameter values from the scene, used before Godot's defaults. */
	scene: Record<string, ParamValue>;
}

const MAIN_SET: UniformSet = { prefix: "", scene: {} };

function valueOf(u: UniformInfo, set: UniformSet): number[] {
	const saved = state.values[set.prefix + u.name];
	const n = componentCount(u.type) * (u.arraySize || 1);
	if (saved && saved.type === u.type && saved.value.length === n) return saved.value;
	const initial = uniformInitialValue(u);
	const scene = set.scene[u.name];
	if (scene && "value" in scene) return initial.map((d, k) => scene.value[k] ?? d);
	return initial;
}

function setValue(u: UniformInfo, set: UniformSet, value: number[]) {
	values[set.prefix + u.name] = value;
	state.values[set.prefix + u.name] = { type: u.type, value };
	saveState();
}

function textureChoice(u: UniformInfo, set: UniformSet): TextureChoice {
	const saved = state.textures[set.prefix + u.name];
	if (saved) return saved;
	const scene = set.scene[u.name];
	if (scene && "texture" in scene) return scene.texture.includes("/") || scene.texture.includes("\\") ? { kind: "image", path: scene.texture } : { kind: scene.texture };
	return { kind: u.hints.defaultTexture ?? "white" };
}

function requestImage(path: string | undefined) {
	if (!path || !renderer || renderer.hasImage(path) || pendingImages.has(path)) return;
	pendingImages.add(path);
	post({ type: "loadImage", path });
}

// ---- panel ----
function fmt(v: number): string {
	return String(Math.round(v * 10000) / 10000);
}

function toHex(v: number[]): string {
	return "#" + v.slice(0, 3).map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, "0")).join("");
}

function numberInput(value: number, step: string, onInput: (v: number) => void): HTMLInputElement {
	const input = el("input", { type: "number", value: fmt(value), step });
	input.addEventListener("input", () => {
		const v = Number.parseFloat(input.value);
		if (Number.isFinite(v)) onInput(v);
	});
	return input;
}

function textureControl(key: string, choice: () => TextureChoice, set: (c: TextureChoice) => void): HTMLElement {
	const select = el("select");
	for (const [kind, label] of Object.entries(PROCEDURAL_LABELS)) select.append(option(kind, label));
	const imageOption = option("image", "Image…");
	select.append(imageOption);
	const path = el("div", { className: "path" });
	const refresh = () => {
		const c = choice();
		select.value = c.kind;
		imageOption.textContent = c.kind === "image" && c.path ? `Image: ${imageLabels.get(c.path) ?? c.path.split(/[\\/]/).pop()}` : "Image…";
		path.textContent = c.kind === "image" && c.path ? (imageLabels.get(c.path) ?? c.path) : "";
		if (c.kind === "image") requestImage(c.path);
	};
	select.addEventListener("change", () => {
		if (select.value === "image") {
			post({ type: "pickImage", uniform: key });
			refresh();
			return;
		}
		set({ kind: select.value as ProceduralKind });
		refresh();
	});
	// picking the already-selected image again
	imageOption.addEventListener("click", () => select.value === "image" && post({ type: "pickImage", uniform: key }));
	textureRefreshers.set(key, refresh);
	refresh();
	return el("div", { className: "controls" }, select, path);
}

function uniformRow(u: UniformInfo, set: UniformSet): HTMLElement {
	const key = set.prefix + u.name;
	const name = el("span", { className: "name", textContent: u.name, title: `${u.scope === "material" ? "" : u.scope + " "}uniform ${u.type} ${u.name}${u.hints.raw.length ? " : " + u.hints.raw.join(", ") : ""}` });
	if (u.scope !== "material") name.append(el("span", { className: "tag", textContent: u.scope }));
	const controls = el("div", { className: "controls" });
	const row = el("div", { className: "row" }, name, controls);
	const value = valueOf(u, set);
	values[key] = value;

	if (u.type === "sampler2D") {
		row.replaceChild(
			textureControl(key, () => textureChoice(u, set), (c) => {
				state.textures[key] = c;
				saveState();
			}),
			controls,
		);
		return row;
	}
	if (u.type.includes("sampler")) {
		controls.append(el("span", { className: "empty", textContent: `${u.type}: placeholder texture (not editable)` }));
		return row;
	}
	if (u.arraySize !== undefined) {
		controls.append(el("span", { className: "empty", textContent: `array [${u.arraySize || "?"}]: defaults only` }));
		return row;
	}
	const isInt = /^(int|uint|ivec|uvec)/.test(u.type);
	const isBool = /^(bool|bvec)/.test(u.type);
	const n = componentCount(u.type);

	if (isBool) {
		for (let k = 0; k < n; k++) {
			const box = el("input", { type: "checkbox", checked: !!value[k] });
			box.addEventListener("change", () => {
				const v = [...values[key]];
				v[k] = box.checked ? 1 : 0;
				setValue(u, set, v);
			});
			controls.append(box);
		}
		return row;
	}
	if (u.hints.enumNames && n === 1) {
		const select = el("select");
		u.hints.enumNames.forEach((label, k) => select.append(option(String(k), label)));
		select.value = String(value[0]);
		select.addEventListener("change", () => setValue(u, set, [Number(select.value)]));
		controls.append(select);
		return row;
	}
	if (u.hints.sourceColor && (n === 3 || n === 4)) {
		const color = el("input", { type: "color", value: toHex(value) });
		const alpha = n === 4 ? el("input", { type: "range", min: "0", max: "1", step: "0.001", value: String(value[3]), title: "alpha" }) : null;
		const text = el("span", { className: "path", textContent: value.map(fmt).join(", ") });
		const update = () => {
			const hex = color.value;
			const rgb = [1, 3, 5].map((o) => Number.parseInt(hex.slice(o, o + 2), 16) / 255);
			const v = alpha ? [...rgb, Number(alpha.value)] : rgb;
			text.textContent = v.map(fmt).join(", ");
			setValue(u, set, v);
		};
		color.addEventListener("input", update);
		alpha?.addEventListener("input", update);
		controls.append(color);
		if (alpha) controls.append(alpha);
		controls.append(text);
		return row;
	}
	if (u.hints.range && n === 1) {
		const { min, max } = u.hints.range;
		const step = u.hints.range.step ?? (isInt ? 1 : (max - min) / 1000);
		const slider = el("input", { type: "range", min: String(min), max: String(max), step: String(step), value: String(value[0]) });
		const num = numberInput(value[0], isInt ? "1" : "any", (v) => {
			slider.value = String(v);
			setValue(u, set, [v]);
		});
		slider.addEventListener("input", () => {
			num.value = fmt(Number(slider.value));
			setValue(u, set, [Number(slider.value)]);
		});
		controls.append(slider, num);
		return row;
	}
	for (let k = 0; k < n; k++) {
		controls.append(
			numberInput(value[k], isInt ? "1" : "0.01", (v) => {
				const next = [...values[key]];
				next[k] = isInt ? Math.round(v) : v;
				setValue(u, set, next);
			}),
		);
	}
	return row;
}

function buildPanel() {
	panel.replaceChildren();
	textureRefreshers.clear();
	if (!result || result.fatal || !result.shaderType) return;

	const builtins = el("details", { open: true }, el("summary", { textContent: "Built-ins" }));
	const ic = el("div", { className: "controls" });
	state.instanceCustom.forEach((v, k) =>
		ic.append(
			numberInput(v, "0.01", (x) => {
				state.instanceCustom[k] = x;
				saveState();
			}),
		),
	);
	builtins.append(el("div", { className: "row" }, el("span", { className: "name", textContent: "INSTANCE_CUSTOM" }), ic));
	if (result.shaderType === "canvas_item") {
		builtins.append(
			el(
				"div",
				{ className: "row" },
				el("span", { className: "name", textContent: "TEXTURE" }),
				textureControl("TEXTURE", () => state.textures["TEXTURE"] ?? { kind: "white" }, (c) => {
					state.textures["TEXTURE"] = c;
					saveState();
				}),
			),
		);
	}
	if (result.shaderType !== "particles") panel.append(builtins);

	if (result.shaderType === "particles" && particles) particlePanel(particles);
	uniformGroups(result.uniforms, { prefix: "", scene: particles?.setup?.processParams ?? {} }, result.shaderType === "particles" ? "Process: " : "");
	if (result.shaderType === "particles" && particles && particles.drawSource !== "fallback") {
		const name = particles.drawPath?.split(/[\\/]/).pop() ?? "";
		const scene = particles.drawSource === "scene" ? (particles.setup?.drawParams ?? {}) : {};
		uniformGroups(particles.draw.uniforms, { prefix: "draw:", scene }, `Draw (${name}): `);
	}
}

function uniformGroups(uniforms: UniformInfo[], set: UniformSet, titlePrefix: string) {
	if (!uniforms.length) {
		panel.append(el("div", { className: "empty", textContent: `${titlePrefix}no uniforms.` }));
		return;
	}
	const groups = new Map<string, UniformInfo[]>();
	for (const u of uniforms) {
		const g = u.group ?? "";
		groups.set(g, [...(groups.get(g) ?? []), u]);
	}
	for (const [group, list] of groups) {
		const box = el("details", { open: true }, el("summary", { textContent: titlePrefix + (group || "Uniforms") }));
		for (const u of list) box.append(uniformRow(u, set));
		panel.append(box);
	}
}

// ---- particles ----
let particles: ParticlePreview | null = null;

const EMITTER_DEFAULTS: EmitterState = {
	amount: 8,
	lifetime: 1,
	oneShot: false,
	explosiveness: 0,
	randomness: 0,
	speedScale: 1,
	localCoords: false,
	drawOrder: 0,
	loopOneShot: true,
	motion: "static",
};

function emitter(): EmitterSettings {
	return { ...EMITTER_DEFAULTS, ...(particles?.setup?.emitter ?? {}), ...(state.emitter ?? {}) };
}

function setEmitter(patch: Partial<EmitterState>) {
	const before = emitter();
	state.emitter = { ...(state.emitter ?? {}), ...patch };
	if (patch.amount !== undefined && Math.floor(patch.amount) !== Math.floor(before.amount)) renderer?.restartParticles();
	saveState();
}

const particleStats = el("span", { className: "path" });

function particlePanel(pp: ParticlePreview) {
	const box = el("details", { open: true }, el("summary", { textContent: "Emitter (GPUParticles3D)" }));
	const e = emitter();
	const row = (label: string, control: HTMLElement, title = "") =>
		box.append(el("div", { className: "row" }, el("span", { className: "name", textContent: label, title }), control));
	const number = (key: "amount" | "lifetime" | "explosiveness" | "randomness" | "speedScale", min: number, max: number, step: number) => {
		const slider = el("input", { type: "range", min: String(min), max: String(max), step: String(step), value: String(e[key]) });
		const num = numberInput(e[key], String(step), (v) => {
			slider.value = String(v);
			setEmitter({ [key]: v });
		});
		slider.addEventListener("input", () => {
			num.value = fmt(Number(slider.value));
			setEmitter({ [key]: Number(slider.value) });
		});
		return el("div", { className: "controls" }, slider, num);
	};
	const check = (key: "oneShot" | "localCoords" | "loopOneShot") => {
		const input = el("input", { type: "checkbox", checked: e[key] });
		input.addEventListener("change", () => {
			setEmitter({ [key]: input.checked });
			if (key === "oneShot") renderer?.restartParticles();
		});
		return el("div", { className: "controls" }, input);
	};
	row("amount", number("amount", 1, 1000, 1));
	row("lifetime", number("lifetime", 0.01, 10, 0.01));
	row("one_shot", check("oneShot"));
	row("explosiveness", number("explosiveness", 0, 1, 0.01));
	row("randomness", number("randomness", 0, 1, 0.01));
	row("speed_scale", number("speedScale", 0, 4, 0.01));
	row("local_coords", check("localCoords"));
	const order = el("select", {}, option("0", "Index"), option("1", "Lifetime"), option("2", "Reverse lifetime"), option("3", "View depth"));
	order.value = String(e.drawOrder);
	order.addEventListener("change", () => setEmitter({ drawOrder: Number(order.value) }));
	row("draw_order", el("div", { className: "controls" }, order));
	row("loop one_shot", check("loopOneShot"), "Preview only: restart a finished one-shot system");
	const motion = el("select", {}, option("static", "Static at origin"), option("circle", "Move in a circle"));
	motion.value = e.motion;
	motion.addEventListener("change", () => {
		setEmitter({ motion: motion.value as EmitterState["motion"] });
		renderer?.restartParticles();
	});
	row("emitter motion", el("div", { className: "controls" }, motion), "Preview only: moves the emitter (its +Z trailing) to show trails and local_coords");
	const restart = el("button", { textContent: "Restart" });
	restart.addEventListener("click", () => renderer?.restartParticles());
	const reset = el("button", { textContent: "Emitter defaults", title: "Back to the scene's (or Godot's) emitter settings" });
	reset.addEventListener("click", () => {
		delete state.emitter;
		renderer?.restartParticles();
		saveState();
		buildPanel();
	});
	box.append(el("div", { className: "controls" }, restart, reset, particleStats));
	panel.append(box);

	const draw = el("details", { open: true }, el("summary", { textContent: "Draw pass" }));
	const select = el("select");
	const sceneDraw = pp.setup?.drawShader;
	select.append(option("@scene", `Scene draw pass${sceneDraw ? ` (${sceneDraw.split(/[\\/]/).pop()})` : " (none)"}`));
	select.append(option("", "None: fallback quads tinted by COLOR"));
	for (const c of pp.choices) select.append(option(c.path, c.label));
	select.value = state.drawShader === undefined ? "@scene" : state.drawShader;
	select.addEventListener("change", () => {
		const path = select.value === "@scene" ? null : select.value;
		if (path === null) delete state.drawShader;
		else state.drawShader = path;
		post({ type: "setDrawShader", path });
	});
	draw.append(el("div", { className: "row" }, el("span", { className: "name", textContent: "shader" }), el("div", { className: "controls" }, select)));
	draw.append(
		el(
			"div",
			{ className: "row" },
			el("span", { className: "name", textContent: "mesh" }),
			el("span", { className: "path", textContent: `${pp.drawMesh.kind} ${pp.drawMesh.size.map(fmt).join(" x ")}` }),
		),
	);
	for (const note of pp.notes) draw.append(el("div", { className: "path", textContent: note }));
	panel.append(draw);
}

function syncToolbar() {
	const spatial = result?.shaderType === "spatial";
	const isParticles = result?.shaderType === "particles";
	meshLabel.style.display = spatial ? "" : "none";
	canvasLabel.style.display = result?.shaderType === "canvas_item" ? "" : "none";
	if (isParticles) meshLabel.style.display = "none";
	meshSelect.value = state.mesh;
	bgSelect.value = state.background;
	canvasSelect.value = canvasFullscreen() ? "fullscreen" : "sprite";
	playButton.textContent = state.playing ? "⏸ TIME" : "▶ TIME";
}

function canvasFullscreen(): boolean {
	return state.canvasMode ? state.canvasMode === "fullscreen" : !!result?.usesScreen;
}

meshSelect.addEventListener("change", () => {
	state.mesh = meshSelect.value as PreviewState["mesh"];
	saveState();
});
bgSelect.addEventListener("change", () => {
	state.background = bgSelect.value as PreviewState["background"];
	saveState();
});
canvasSelect.addEventListener("change", () => {
	state.canvasMode = canvasSelect.value as "sprite" | "fullscreen";
	saveState();
});
playButton.addEventListener("click", () => {
	state.playing = !state.playing;
	syncToolbar();
	saveState();
});
rewindButton.addEventListener("click", () => (time = 0));
cameraButton.addEventListener("click", () => {
	camera = { ...DEFAULT_CAMERA };
	spriteScale = 1;
});
resetButton.addEventListener("click", () => {
	state.values = {};
	state.textures = {};
	state.instanceCustom = [0, 0, 0, 0];
	renderer?.restartParticles();
	for (const k of Object.keys(values)) delete values[k];
	buildPanel();
	saveState();
});

// ---- view interaction ----
let drag: { x: number; y: number } | null = null;
canvas.addEventListener("pointerdown", (e) => {
	drag = { x: e.clientX, y: e.clientY };
	canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
	if (!drag) return;
	camera.yaw -= (e.clientX - drag.x) * 0.01;
	camera.pitch = Math.max(-1.55, Math.min(1.55, camera.pitch + (e.clientY - drag.y) * 0.01));
	drag = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener("pointerup", () => (drag = null));
canvas.addEventListener("dblclick", () => {
	camera = { ...DEFAULT_CAMERA };
	spriteScale = 1;
});
canvas.addEventListener(
	"wheel",
	(e) => {
		e.preventDefault();
		const f = Math.exp(e.deltaY * 0.001);
		camera.distance = Math.max(0.3, Math.min(50, camera.distance * f));
		spriteScale = Math.max(0.05, Math.min(20, spriteScale / f));
	},
	{ passive: false },
);
let split: number | null = null;
splitter.addEventListener("pointerdown", (e) => {
	split = e.clientY;
	splitter.setPointerCapture(e.pointerId);
});
splitter.addEventListener("pointermove", (e) => {
	if (split === null) return;
	const top = stage.getBoundingClientRect().top;
	const h = Math.max(120, Math.min(window.innerHeight - 80, e.clientY - top));
	stage.style.flex = `0 0 ${h}px`;
});
splitter.addEventListener("pointerup", () => (split = null));

// ---- diagnostics ----
function showDiagnostics(items: ShownDiagnostic[]) {
	overlay.replaceChildren();
	const shown = items.filter((d) => d.severity === "error").concat(items.filter((d) => d.severity === "warning"));
	for (const d of shown) overlay.append(el("div", { className: d.severity, textContent: `${d.file}:${d.line}: ${d.message}` }));
	overlay.style.display = shown.length ? "block" : "none";
}

// ---- messages ----
function onShader(msg: Extract<ToWebview, { type: "shader" }>) {
	version = msg.version;
	result = msg.result;
	if (!stateLoaded) {
		state = { ...defaultState(), ...(msg.state ?? {}) };
		stateLoaded = true;
	}
	particles = msg.particles ?? null;
	const wanted = result.shaderType === "particles" ? PARTICLE_CAMERA : MESH_CAMERA;
	if (wanted !== DEFAULT_CAMERA) {
		DEFAULT_CAMERA = wanted;
		camera = { ...wanted };
	}
	const runnable = result.shaderType === "particles" ? !!result.particles && !!particles : !!result.vertex && !!result.fragment;
	if (result.fatal || !runnable) {
		renderer?.clearProgram();
		message.textContent = result.fatal ?? "Shader could not be transpiled.";
		message.style.display = "flex";
	} else {
		message.style.display = renderer ? "none" : "flex";
		if (renderer) {
			const logs: { stage: CompileStage; log: string }[] = [];
			if (result.shaderType === "particles" && particles) {
				const hadProgram = renderer.hasParticleProgram;
				const sim = renderer.compileParticles(result);
				logs.push({ stage: "particles", log: sim.vertexLog }, { stage: "particles-link", log: sim.linkLog });
				const draw = renderer.compileDraw(particles.draw);
				logs.push({ stage: "draw-vertex", log: draw.vertexLog }, { stage: "draw-fragment", log: draw.fragmentLog }, { stage: "draw-link", log: draw.linkLog });
				if (sim.ok || !hadProgram) renderer.restartParticles();
			} else {
				const outcome = renderer.compile(result);
				logs.push({ stage: "vertex", log: outcome.vertexLog }, { stage: "fragment", log: outcome.fragmentLog }, { stage: "link", log: outcome.linkLog });
			}
			post({ type: "compiled", version, logs });
		}
	}
	const uniformsKey = (list: UniformInfo[]) => list.map((u) => [u.name, u.type, u.arraySize, u.group, u.scope, u.hints, u.defaultValue]);
	const signature = JSON.stringify([
		result.shaderType,
		uniformsKey(result.uniforms),
		particles && [particles.drawPath, particles.drawSource, uniformsKey(particles.draw.uniforms), particles.notes, particles.choices.length, particles.setup?.scene],
	]);
	if (signature !== uniformSignature) {
		uniformSignature = signature;
		buildPanel();
	}
	syncToolbar();
}

window.addEventListener("message", (event: MessageEvent<ToWebview>) => {
	const msg = event.data;
	switch (msg.type) {
		case "shader":
			onShader(msg);
			break;
		case "diagnostics":
			if (msg.version === version) showDiagnostics(msg.items);
			break;
		case "image": {
			imageLabels.set(msg.path, msg.label);
			const bytes = Uint8Array.from(atob(msg.base64), (c) => c.charCodeAt(0));
			createImageBitmap(new Blob([bytes], { type: msg.mime }), { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" })
				.then((bitmap) => {
					pendingImages.delete(msg.path);
					renderer?.addImage(msg.path, bitmap);
					textureRefreshers.forEach((r) => r());
				})
				.catch((e) => showDiagnostics([{ file: msg.label, line: 0, severity: "error", message: `Can't decode image: ${e}` }]));
			break;
		}
		case "texturePicked":
			if (msg.path) {
				state.textures[msg.uniform] = { kind: "image", path: msg.path };
				saveState();
			}
			textureRefreshers.get(msg.uniform)?.();
			break;
	}
});

// ---- loop ----
function renderFrame(dt: number) {
	const step = state.playing ? dt : 0;
	time += step;
	timeLabel.textContent = `${time.toFixed(2)} s`;
	if (renderer && result && !result.fatal) {
		renderer.render({
			time,
			instanceCustom: state.instanceCustom,
			background: state.background,
			mesh: state.mesh,
			canvasFullscreen: canvasFullscreen(),
			camera,
			spriteScale,
			values,
			textures: state.textures,
			canvasTexture: state.textures["TEXTURE"] ?? { kind: "white" },
			particles: result.shaderType === "particles" && particles ? { dt: step, emitter: emitter(), drawMesh: particles.drawMesh } : undefined,
		});
		if (result.shaderType === "particles") {
			const data = renderer.particleData;
			let active = 0;
			for (let i = 28; i < data.length; i += 32) if (data[i] > 0.5) active++;
			particleStats.textContent = `${active} active, t = ${renderer.particleSystemTime.toFixed(2)} s`;
		}
	}
}

/** Set by the headless validation harness: frames are then stepped on demand with a fixed delta. */
const testHook = (window as unknown as { __GDSHADER_TEST__?: Record<string, unknown> }).__GDSHADER_TEST__;
if (testHook) {
	testHook.advance = (frames: number, dt = 1 / 60) => {
		for (let i = 0; i < frames; i++) renderFrame(dt);
	};
	testHook.particles = () => ({ data: Array.from(renderer?.particleData ?? []), systemTime: renderer?.particleSystemTime ?? 0 });
} else {
	let last = performance.now();
	const frame = (now: number) => {
		const dt = Math.min(0.1, (now - last) / 1000);
		last = now;
		renderFrame(dt);
		requestAnimationFrame(frame);
	};
	requestAnimationFrame(frame);
}
syncToolbar();
post({ type: "ready" });
