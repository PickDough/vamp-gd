import { GLSL_RESERVED, wrapFragment, wrapParticles, wrapVertex, type StageContext, type Varying } from "./builtins";
import { matchBracket, tokenize, type Token } from "./lexer";
import { preprocess } from "./preprocess";
import type {
	Diagnostic,
	LineMap,
	LineOrigin,
	RenderState,
	ShaderType,
	StageSource,
	TranspileOptions,
	TranspileResult,
	UniformHints,
	UniformInfo,
} from "./types";
import { evaluateConstant } from "./values";

export * from "./types";
export { evaluateConstant, componentCount, uniformInitialValue } from "./values";

interface FunctionItem {
	name: string;
	start: number;
	end: number;
	/** Token index of the name. */
	nameToken: number;
	/** Identifiers referenced in the body. */
	ids: Set<string>;
}

interface Edit {
	start: number;
	end: number;
	text: string;
}

const PRECISIONS = new Set(["lowp", "mediump", "highp"]);
const INTERPOLATION = new Set(["flat", "smooth"]);
const SHADER_TYPES = new Set(["canvas_item", "spatial", "particles", "sky", "fog"]);

/** Godot-only words that must not survive into GLSL (used by the tests). */
export const GODOT_ONLY_PATTERNS: RegExp[] = [
	/\bshader_type\b/,
	/\brender_mode\b/,
	/\bgroup_uniforms\b/,
	/\binstance\s+uniform\b/,
	/\bglobal\s+uniform\b/,
	/\bvarying\b/,
	/\bhint_\w+/,
	/\bsource_color\b/,
	/\bfilter_(nearest|linear)\w*/,
	/\brepeat_(enable|disable)\b/,
	/#\s*include\b/,
	/\buniform\b[^;]*=/,
	/\buniform\b[^;]*:/,
];

function emptyRender(): RenderState {
	return { unshaded: false, cull: "back", blend: "mix", depthDraw: "opaque", depthTest: true, transparent: false };
}

/** Applies non-overlapping edits (outer edits win) and keeps the line count of every replaced range. */
function applyEdits(text: string, edits: Edit[]): string {
	const sorted = [...edits].sort((a, b) => a.start - b.start || b.end - a.end);
	let out = "";
	let pos = 0;
	for (const e of sorted) {
		if (e.start < pos) continue;
		out += text.slice(pos, e.start);
		const removed = text.slice(e.start, e.end);
		const newlines = removed.split("\n").length - 1;
		out += e.text + "\n".repeat(newlines);
		pos = e.end;
	}
	return out + text.slice(pos);
}

function parseHints(tokens: Token[], diagnostics: Diagnostic[], origin: LineOrigin): UniformHints {
	const hints: UniformHints = { raw: [] };
	let i = 0;
	while (i < tokens.length) {
		const name = tokens[i].text;
		let args: Token[][] = [];
		let next = i + 1;
		if (tokens[next]?.text === "(") {
			const close = matchBracket(tokens, next);
			let current: Token[] = [];
			let depth = 0;
			for (let k = next + 1; k < close; k++) {
				const t = tokens[k];
				if (t.text === "(") depth++;
				if (t.text === ")") depth--;
				if (t.text === "," && depth === 0) {
					args.push(current);
					current = [];
				} else current.push(t);
			}
			if (current.length) args.push(current);
			next = close + 1;
		}
		hints.raw.push(name);
		switch (name) {
			case "hint_range": {
				const values = args.map((a) => evaluateConstant(a)?.[0]);
				if (values.length >= 2 && values.every((v) => v !== undefined)) {
					hints.range = { min: values[0]!, max: values[1]!, step: values[2] };
				} else diagnostics.push({ ...origin, severity: "warning", message: "Couldn't read hint_range arguments." });
				break;
			}
			case "hint_enum":
				hints.enumNames = args.map((a) => a.map((t) => t.text.replace(/^"|"$/g, "")).join(""));
				break;
			case "source_color":
			case "hint_color":
				hints.sourceColor = true;
				break;
			case "hint_default_white":
			case "hint_albedo":
			case "hint_white":
				hints.defaultTexture = "white";
				break;
			case "hint_default_black":
			case "hint_black":
			case "hint_black_albedo":
				hints.defaultTexture = "black";
				break;
			case "hint_default_transparent":
				hints.defaultTexture = "transparent";
				break;
			case "hint_normal":
				hints.defaultTexture = "normal";
				break;
			case "hint_screen_texture":
				hints.defaultTexture = "screen";
				break;
			case "hint_depth_texture":
				hints.defaultTexture = "depth";
				break;
			case "hint_normal_roughness_texture":
				hints.defaultTexture = "normal_roughness";
				break;
			case "repeat_enable":
				hints.repeat = true;
				break;
			case "repeat_disable":
				hints.repeat = false;
				break;
			default:
				if (name.startsWith("filter_")) hints.filter = name.slice("filter_".length) as UniformHints["filter"];
		}
		i = next;
		if (tokens[i]?.text === ",") i++;
		else if (i < tokens.length) {
			diagnostics.push({ ...origin, severity: "warning", message: `Unexpected "${tokens[i].text}" in uniform hints.` });
			break;
		}
	}
	return hints;
}

function arraySize(tokens: Token[], at: number): { suffix: string; size?: number; next: number } {
	if (tokens[at]?.text !== "[") return { suffix: "", next: at };
	const close = matchBracket(tokens, at);
	const inner = tokens.slice(at + 1, close);
	const size = inner.length === 1 && inner[0].kind === "num" ? Number.parseInt(inner[0].text, 10) : undefined;
	return { suffix: "[" + inner.map((t) => t.text).join("") + "]", size, next: close + 1 };
}

export function transpile(options: TranspileOptions): TranspileResult {
	const pre = preprocess(options);
	const diagnostics: Diagnostic[] = [...pre.diagnostics];
	const text = pre.lines.join("\n");
	const tokens = tokenize(text);
	const originAt = (offset: number): LineOrigin => {
		let line = 0;
		for (let k = 0; k < offset && k < text.length; k++) if (text.charCodeAt(k) === 10) line++;
		return pre.origins[Math.min(line, pre.origins.length - 1)] ?? { file: options.file, line: 1 };
	};

	const result: TranspileResult = {
		ok: false,
		shaderType: null,
		uniforms: [],
		renderModes: [],
		render: emptyRender(),
		diagnostics,
		includes: pre.includes,
		usesScreen: false,
	};

	const common: Edit[] = [];
	const functions: FunctionItem[] = [];
	const varyings: { varying: Varying; type: string; flat: boolean; start: number; end: number }[] = [];
	const uniformEdits: Edit[] = [];
	let group: string | undefined;

	const renamed = (name: string) => (GLSL_RESERVED.has(name) || name.startsWith("gl_") || name.includes("__") ? `_r_${name.replace(/__+/g, "_")}` : name);

	// identifier renames and brace initializers apply everywhere
	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i];
		if (t.kind === "id" && renamed(t.text) !== t.text) common.push({ start: t.start, end: t.end, text: renamed(t.text) });
		if (t.text === "=" && tokens[i + 1]?.text === "{") {
			// walk back over `name[N]` / `type[N] name` to the element type
			let k = i - 1;
			const skipArray = () => {
				if (tokens[k]?.text !== "]") return;
				while (k >= 0 && tokens[k].text !== "[") k--;
				k--;
			};
			skipArray();
			k--;
			skipArray();
			const type = tokens[k];
			const close = matchBracket(tokens, i + 1);
			if (type?.kind === "id" && close < tokens.length) {
				common.push({ start: tokens[i + 1].start, end: tokens[i + 1].end, text: `${type.text}[](` });
				common.push({ start: tokens[close].start, end: tokens[close].end, text: ")" });
			}
		}
	}

	// top-level items
	let i = 0;
	while (i < tokens.length) {
		const first = tokens[i];
		if (first.kind === "pp") {
			i++;
			continue;
		}
		let j = i;
		let isFunction = false;
		let sawAssign = false;
		while (j < tokens.length) {
			const t = tokens[j];
			if (t.text === "=") sawAssign = true;
			if (t.text === "(" || t.text === "[") {
				j = matchBracket(tokens, j) + 1;
				continue;
			}
			if (t.text === "{") {
				const close = matchBracket(tokens, j);
				if (first.text !== "struct" && !sawAssign && tokens.slice(i, j).some((x) => x.text === "(")) {
					isFunction = true;
					j = close;
					break;
				}
				j = close + 1;
				continue;
			}
			if (t.text === ";") break;
			j++;
		}
		const stmt = tokens.slice(i, Math.min(j, tokens.length));
		const start = first.start;
		const end = tokens[Math.min(j, tokens.length - 1)].end;
		const origin = originAt(start);

		if (isFunction) {
			const paren = stmt.findIndex((x) => x.text === "(");
			const nameToken = i + paren - 1;
			const braceIndex = tokens.findIndex((x, k) => k > i + paren && x.text === "{");
			const ids = new Set(tokens.slice(braceIndex, j + 1).filter((x) => x.kind === "id").map((x) => x.text));
			functions.push({ name: tokens[nameToken].text, start, end, nameToken, ids });
		} else if (first.text === "shader_type") {
			const type = stmt[1]?.text;
			if (!type || !SHADER_TYPES.has(type)) {
				diagnostics.push({ ...origin, severity: "error", message: `Unknown shader_type "${type ?? ""}".` });
			} else result.shaderType = type as ShaderType;
			common.push({ start, end, text: "" });
		} else if (first.text === "render_mode") {
			result.renderModes.push(...stmt.slice(1).filter((x) => x.kind === "id").map((x) => x.text));
			common.push({ start, end, text: "" });
		} else if (first.text === "group_uniforms") {
			group = stmt.length > 1 ? stmt.slice(1).map((x) => x.text).join("") : undefined;
			common.push({ start, end, text: "" });
		} else if (first.text === "uniform" || ((first.text === "instance" || first.text === "global") && stmt[1]?.text === "uniform")) {
			const scope = first.text === "uniform" ? "material" : (first.text as "instance" | "global");
			let k = first.text === "uniform" ? 1 : 2;
			const precision = PRECISIONS.has(stmt[k]?.text) ? stmt[k++].text : "";
			const type = stmt[k++]?.text ?? "";
			const pre1 = arraySize(stmt, k);
			k = pre1.next;
			const nameTok = stmt[k++];
			const post = arraySize(stmt, k);
			k = post.next;
			const array = post.suffix || pre1.suffix;
			const size = post.size ?? pre1.size;
			let hintTokens: Token[] = [];
			let defaultTokens: Token[] = [];
			if (stmt[k]?.text === ":") {
				const eq = stmt.findIndex((x, n) => n > k && x.text === "=");
				hintTokens = stmt.slice(k + 1, eq < 0 ? stmt.length : eq);
				k = eq < 0 ? stmt.length : eq;
			}
			if (stmt[k]?.text === "=") defaultTokens = stmt.slice(k + 1);
			if (!nameTok || nameTok.kind !== "id") {
				diagnostics.push({ ...origin, severity: "error", message: "Couldn't parse uniform declaration." });
				common.push({ start, end, text: "" });
			} else {
				const hints = parseHints(hintTokens, diagnostics, origin);
				// a "noise" sampler is almost always fed a NoiseTexture in the material; preview it with one
				const plain = !hints.defaultTexture || hints.defaultTexture === "white" || hints.defaultTexture === "black";
				if (plain && type === "sampler2D" && /noise/i.test(nameTok.text)) hints.defaultTexture = "fbm";
				let defaultValue: number[] | null = null;
				if (defaultTokens.length) {
					defaultValue = evaluateConstant(defaultTokens);
					if (!defaultValue) {
						diagnostics.push({
							...origin,
							severity: "warning",
							message: `Preview can't evaluate the default value of "${nameTok.text}"; it starts at zero.`,
						});
					}
				}
				if (hints.defaultTexture === "screen") result.usesScreen = true;
				const glslName = renamed(nameTok.text);
				result.uniforms.push({
					name: nameTok.text,
					glslName,
					type,
					arraySize: array ? (size ?? 0) : undefined,
					group,
					scope,
					hints,
					defaultValue,
					origin,
				});
				uniformEdits.push({ start, end, text: `uniform ${precision ? precision + " " : ""}${type} ${glslName}${array};` });
			}
		} else if (first.text === "varying") {
			let k = 1;
			let flat = false;
			while (INTERPOLATION.has(stmt[k]?.text) || PRECISIONS.has(stmt[k]?.text)) {
				if (stmt[k].text === "flat") flat = true;
				k++;
			}
			const typeStart = k;
			const type = stmt[k++]?.text ?? "";
			const nameTok = stmt[k++];
			const arr = arraySize(stmt, k);
			if (!nameTok) {
				diagnostics.push({ ...origin, severity: "error", message: "Couldn't parse varying declaration." });
			} else {
				const precision = stmt.slice(1, typeStart).filter((x) => PRECISIONS.has(x.text)).map((x) => x.text + " ").join("");
				varyings.push({
					varying: { name: renamed(nameTok.text), arraySuffix: arr.suffix },
					type: precision + type,
					flat: flat || /^(u?int|[iu]vec\d)$/.test(type),
					start,
					end,
				});
			}
		}
		i = j + 1;
	}

	if (!result.shaderType) {
		result.fatal = "No shader_type declaration found.";
		if (!diagnostics.some((d) => d.severity === "error")) diagnostics.push({ file: options.file, line: 1, severity: "error", message: result.fatal });
		return result;
	}
	if (result.shaderType !== "spatial" && result.shaderType !== "canvas_item" && result.shaderType !== "particles") {
		result.fatal = `shader_type ${result.shaderType} can't be previewed (only canvas_item, spatial and particles).`;
		return result;
	}
	const isParticles = result.shaderType === "particles";

	// render state
	const modes = new Set(result.renderModes);
	const render = result.render;
	render.unshaded = modes.has("unshaded");
	render.cull = modes.has("cull_disabled") ? "disabled" : modes.has("cull_front") ? "front" : "back";
	render.blend = modes.has("blend_add") ? "add" : modes.has("blend_sub") ? "sub" : modes.has("blend_mul") ? "mul" : modes.has("blend_premul_alpha") ? "premul_alpha" : "mix";
	render.depthDraw = modes.has("depth_draw_always") ? "always" : modes.has("depth_draw_never") ? "never" : "opaque";
	render.depthTest = !modes.has("depth_test_disabled");

	const byName = new Map<string, FunctionItem[]>();
	for (const f of functions) byName.set(f.name, [...(byName.get(f.name) ?? []), f]);
	const idsOf = (name: string) => new Set((byName.get(name) ?? []).flatMap((f) => [...f.ids]));
	const vertexIds = idsOf("vertex");
	const fragmentIds = idsOf("fragment");
	const isSpatial = result.shaderType === "spatial";
	const callLight = isSpatial && !render.unshaded && byName.has("light");
	const lightIds = callLight ? idsOf("light") : new Set<string>();

	if (isSpatial) {
		render.transparent = fragmentIds.has("ALPHA") || lightIds.has("ALPHA") || render.blend !== "mix" || modes.has("depth_prepass_alpha");
		if (fragmentIds.has("ALPHA_SCISSOR_THRESHOLD")) render.transparent = render.blend !== "mix";
	} else render.transparent = true;
	if (fragmentIds.has("SCREEN_UV") || fragmentIds.has("SCREEN_PIXEL_SIZE")) result.usesScreen = result.usesScreen || fragmentIds.has("SCREEN_UV");

	if (byName.has("light") && !isSpatial) {
		diagnostics.push({ ...originAt(byName.get("light")![0].start), severity: "warning", message: "canvas_item light() isn't previewed (no 2D lights)." });
	}
	for (const name of isParticles ? ["vertex", "fragment", "light"] : ["start", "process"]) {
		if (byName.has(name)) diagnostics.push({ ...originAt(byName.get(name)![0].start), severity: "warning", message: `${name}() ${isParticles ? "isn't a particles function" : "is a particles function"}; ignored.` });
	}

	const reachable = (roots: string[]): Set<string> => {
		const seen = new Set<string>();
		const queue = roots.filter((r) => byName.has(r));
		while (queue.length) {
			const name = queue.pop()!;
			if (seen.has(name)) continue;
			seen.add(name);
			for (const id of idsOf(name)) if (byName.has(id) && !seen.has(id)) queue.push(id);
		}
		return seen;
	};

	const stage = (which: "vertex" | "fragment" | "particles"): StageSource => {
		const roots = which === "particles" ? ["start", "process"] : which === "vertex" ? ["vertex"] : callLight ? ["fragment", "light"] : ["fragment"];
		const keep = reachable(roots);
		const edits: Edit[] = [...common, ...uniformEdits];
		for (const f of functions) if (!keep.has(f.name)) edits.push({ start: f.start, end: f.end, text: "" });
		for (const v of varyings) {
			if (which === "particles") {
				edits.push({ start: v.start, end: v.end, text: "" });
				continue;
			}
			const qualifier = (v.flat ? "flat " : "") + (which === "vertex" ? "out" : "in");
			const { name, arraySuffix } = v.varying;
			edits.push({ start: v.start, end: v.end, text: `${qualifier} ${v.type} _gdv_${name}${arraySuffix}; ${v.type} ${name}${arraySuffix};` });
		}
		const body = applyEdits(text, edits);
		const ctx: StageContext = {
			shaderType: isParticles ? "spatial" : (result.shaderType as "spatial" | "canvas_item"),
			modes,
			render,
			hasVertex: byName.has("vertex"),
			hasFragment: byName.has("fragment"),
			callLight,
			vertexIds,
			fragmentIds,
			lightIds,
			varyings: varyings.map((v) => v.varying),
		};
		const wrapped =
			which === "particles"
				? wrapParticles({ modes, hasStart: byName.has("start"), hasProcess: byName.has("process") })
				: which === "vertex"
					? wrapVertex(ctx)
					: wrapFragment(ctx);
		const headerLines = wrapped.header.split("\n");
		const bodyLines = body.split("\n");
		const footerLines = wrapped.footer.split("\n");
		const lineMap: LineMap = [...headerLines.map(() => null), ...pre.origins.slice(0, bodyLines.length), ...footerLines.map(() => null)];
		return { code: [...headerLines, ...bodyLines, ...footerLines].join("\n"), lineMap };
	};

	if (isParticles) {
		if (varyings.length) diagnostics.push({ ...originAt(varyings[0].start), severity: "warning", message: "Varyings have no meaning in a particles shader; ignored." });
		result.particles = stage("particles");
	} else {
		result.vertex = stage("vertex");
		result.fragment = stage("fragment");
	}
	result.ok = !diagnostics.some((d) => d.severity === "error");
	return result;
}

/**
 * Turns a WebGL/ANGLE/glslang info log ("ERROR: 0:12: 'x' : undeclared identifier") into diagnostics on the
 * user's files. Lines in generated code are reported on line 1 of `fallbackFile`.
 */
export function mapGlslLog(log: string, lineMap: LineMap, fallbackFile: string, stageName: string): Diagnostic[] {
	const out: Diagnostic[] = [];
	for (const raw of log.split("\n")) {
		const line = raw.trim();
		if (!line) continue;
		const m = /^(ERROR|WARNING):\s*\d+:(\d+):\s*(.*)$/.exec(line);
		if (!m) {
			if (/error/i.test(line)) out.push({ file: fallbackFile, line: 1, severity: "error", message: `${stageName}: ${line}` });
			continue;
		}
		const origin = lineMap[Number(m[2]) - 1];
		const severity = m[1] === "ERROR" ? "error" : "warning";
		if (origin) out.push({ ...origin, severity, message: m[3] });
		else out.push({ file: fallbackFile, line: 1, severity, message: `${stageName} (generated code, line ${m[2]}): ${m[3]}` });
	}
	return out;
}

export * from "./scene";
export { PARTICLE_FLOATS, PARTICLE_OUTPUTS, PARTICLES_FRAGMENT } from "./builtins";

/** Virtual file name of the fallback particle draw shader (diagnostics on it aren't put on disk files). */
export const FALLBACK_DRAW_FILE = "/__gdshader_preview__/particle_fallback.gdshader";

/** Drawn when a particles shader has no draw pass shader: a small camera-facing disc tinted by the particle COLOR. */
export const FALLBACK_DRAW_SHADER = `shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never;

void vertex() {
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(
			INV_VIEW_MATRIX[0] * length(MODEL_MATRIX[0].xyz),
			INV_VIEW_MATRIX[1] * length(MODEL_MATRIX[1].xyz),
			INV_VIEW_MATRIX[2] * length(MODEL_MATRIX[2].xyz),
			MODEL_MATRIX[3]);
}

void fragment() {
	float d = length(UV - 0.5) * 2.0;
	ALBEDO = COLOR.rgb;
	ALPHA = COLOR.a * (1.0 - smoothstep(0.8, 1.0, d));
}
`;
