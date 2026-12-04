export type ShaderType = "canvas_item" | "spatial" | "particles" | "sky" | "fog";

/** Where a line of preprocessed or generated code came from. `file` is an absolute path. */
export interface LineOrigin {
	file: string;
	line: number;
}

export interface Diagnostic {
	file: string;
	/** 1-based. */
	line: number;
	message: string;
	severity: "error" | "warning";
}

export interface UniformHints {
	range?: { min: number; max: number; step?: number };
	sourceColor?: boolean;
	enumNames?: string[];
	/** Texture the sampler shows by default: from hint_default_* / hint_normal / hint_screen_texture etc. */
	defaultTexture?: "white" | "black" | "transparent" | "normal" | "screen" | "depth" | "normal_roughness" | "fbm";
	filter?: "nearest" | "linear" | "nearest_mipmap" | "linear_mipmap" | "nearest_mipmap_anisotropic" | "linear_mipmap_anisotropic";
	repeat?: boolean;
	raw: string[];
}

export interface UniformInfo {
	name: string;
	/** Name in the generated GLSL (differs from `name` when it is a GLSL reserved word). */
	glslName: string;
	/** GLSL type as written (precision stripped), e.g. "vec3", "sampler2D". */
	type: string;
	arraySize?: number;
	group?: string;
	scope: "material" | "instance" | "global";
	hints: UniformHints;
	/** Flattened numeric default (booleans as 0/1). Null when none was given or it couldn't be evaluated. */
	defaultValue: number[] | null;
	origin: LineOrigin;
}

export type LineMap = (LineOrigin | null)[];

export interface StageSource {
	code: string;
	/** lineMap[i] is the origin of output line i + 1 (null for generated lines). */
	lineMap: LineMap;
}

export interface RenderState {
	unshaded: boolean;
	cull: "back" | "front" | "disabled";
	blend: "mix" | "add" | "sub" | "mul" | "premul_alpha";
	depthDraw: "opaque" | "always" | "never";
	depthTest: boolean;
	/** Blending enabled (ALPHA written, a blend mode other than mix, or canvas_item). */
	transparent: boolean;
}

export interface TranspileResult {
	ok: boolean;
	shaderType: ShaderType | null;
	vertex?: StageSource;
	fragment?: StageSource;
	/** particles: one vertex shader run per particle with transform feedback (see PARTICLE_OUTPUTS). */
	particles?: StageSource;
	uniforms: UniformInfo[];
	renderModes: string[];
	render: RenderState;
	diagnostics: Diagnostic[];
	/** Every file read through #include (absolute paths), for watching. */
	includes: string[];
	/** Shader reads the screen (SCREEN_UV / hint_screen_texture). */
	usesScreen: boolean;
	/** Message to show instead of a preview (unsupported shader type, fatal parse error). */
	fatal?: string;
}

export interface TranspileOptions {
	/** Absolute path of the shader. */
	file: string;
	source: string;
	/** Folder containing project.godot; `res://` resolves against it. */
	projectRoot: string;
	/** Returns file text, or null when it can't be read. */
	readFile: (absolutePath: string) => string | null;
}
