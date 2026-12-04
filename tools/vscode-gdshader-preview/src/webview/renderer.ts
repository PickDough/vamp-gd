import type { Background, MeshKind, TextureChoice } from "../protocol";
import type { RenderState, ShaderType, TranspileResult, UniformInfo } from "../transpiler/types";
import { cameraTransform, identity, invert, multiply, normalize, perspective, translation, type Mat4, type Vec3 } from "./math";
import { buildMesh, canvasQuad, type MeshData } from "./meshes";
import { procedural, type Pixels, type ProceduralKind } from "./textures";
import { PARTICLE_FLOATS, PARTICLE_OUTPUTS, PARTICLES_FRAGMENT } from "../transpiler/builtins";

export interface CompileOutcome {
	ok: boolean;
	vertexLog: string;
	fragmentLog: string;
	linkLog: string;
}

/** GPUParticles3D node settings (not part of the shader). */
export interface EmitterSettings {
	amount: number;
	lifetime: number;
	oneShot: boolean;
	explosiveness: number;
	randomness: number;
	speedScale: number;
	localCoords: boolean;
	/** Godot's DrawOrder: 0 index, 1 lifetime, 2 reverse lifetime, 3 view depth. */
	drawOrder: number;
	/** Preview only: restart a finished one-shot system. */
	loopOneShot: boolean;
	/** Preview only: move the emitter around a circle (its +Z trailing) to show local_coords and trails. */
	motion: "static" | "circle";
}

export interface ParticleFrame {
	/** Real frame time in seconds (0 when paused); scaled by speedScale here. */
	dt: number;
	emitter: EmitterSettings;
	drawMesh: { kind: MeshKind; size: number[] };
}

interface Simulation {
	amount: number;
	buffers: WebGLBuffer[];
	vaos: WebGLVertexArrayObject[];
	feedback: WebGLTransformFeedback | null;
	source: number;
	systemTime: number;
	prevPhase: number;
	seed: number;
	restart: boolean;
	data: Float32Array;
}

export interface FrameInputs {
	time: number;
	instanceCustom: number[];
	background: Background;
	mesh: MeshKind;
	canvasFullscreen: boolean;
	camera: { yaw: number; pitch: number; distance: number };
	spriteScale: number;
	/** Current value of each uniform, by Godot name. */
	values: Record<string, number[]>;
	textures: Record<string, TextureChoice>;
	canvasTexture: TextureChoice;
	/** Set when previewing a particles shader. */
	particles?: ParticleFrame;
}

interface Program {
	program: WebGLProgram;
	shaderType: ShaderType;
	render: RenderState;
	uniforms: UniformInfo[];
	locations: Map<string, WebGLUniformLocation | null>;
	/** Every active sampler uniform: GLSL name, type, texture unit. */
	samplers: { name: string; type: number; unit: number }[];
}

interface GpuMesh {
	vao: WebGLVertexArrayObject;
	count: number;
	buffers: WebGLBuffer[];
}

interface GpuTexture {
	texture: WebGLTexture;
	width: number;
	height: number;
}

const LIGHT_DIRECTION: Vec3 = normalize([-0.6, 0.7, 0.4]);
const LIGHT_COLOR: Vec3 = [1, 1, 1];
const AMBIENT: Vec3 = [0.25, 0.25, 0.28];

function srgbToLinear(c: number): number {
	return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export class Renderer {
	readonly gl: WebGL2RenderingContext;
	private current: Program | null = null;
	private particleProgram: Program | null = null;
	private drawProgram: Program | null = null;
	private instanceBuffer: WebGLBuffer | null = null;
	private sim: Simulation = {
		amount: 0,
		buffers: [],
		vaos: [],
		feedback: null,
		source: 0,
		systemTime: 0,
		prevPhase: 0,
		seed: 1,
		restart: true,
		data: new Float32Array(0),
	};
	private meshes = new Map<string, GpuMesh>();
	private textures = new Map<string, GpuTexture>();
	private images = new Map<string, ImageBitmap>();
	private samplerObjects = new Map<string, WebGLSampler>();
	private dummies = new Map<number, WebGLTexture>();
	private backgroundProgram: WebGLProgram;
	private backgroundVao: WebGLVertexArrayObject;

	constructor(private canvas: HTMLCanvasElement) {
		const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, premultipliedAlpha: false });
		if (!gl) throw new Error("WebGL2 is not available in this webview.");
		this.gl = gl;
		this.backgroundProgram = this.link(
			"#version 300 es\nvoid main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }",
			"#version 300 es\nprecision highp float;\nuniform float size;\nout vec4 color;\nvoid main() { vec2 c = floor(gl_FragCoord.xy / size); float k = mod(c.x + c.y, 2.0); color = vec4(vec3(mix(0.55, 0.75, k)), 1.0); }",
		).program!;
		this.backgroundVao = gl.createVertexArray()!;
	}

	get hasParticleProgram(): boolean {
		return !!this.particleProgram;
	}

	get shaderType(): ShaderType | null {
		return this.current?.shaderType ?? null;
	}

	private link(vs: string, fs: string, feedback?: string[]): { program: WebGLProgram | null } & CompileOutcome {
		const gl = this.gl;
		const compile = (type: number, src: string) => {
			const s = gl.createShader(type)!;
			gl.shaderSource(s, src);
			gl.compileShader(s);
			const ok = gl.getShaderParameter(s, gl.COMPILE_STATUS) as boolean;
			return { shader: s, ok, log: ok ? "" : gl.getShaderInfoLog(s) || "compile failed" };
		};
		const v = compile(gl.VERTEX_SHADER, vs);
		const f = compile(gl.FRAGMENT_SHADER, fs);
		let linkLog = "";
		let program: WebGLProgram | null = null;
		if (v.ok && f.ok) {
			program = gl.createProgram()!;
			gl.attachShader(program, v.shader);
			gl.attachShader(program, f.shader);
			if (feedback) gl.transformFeedbackVaryings(program, feedback, gl.INTERLEAVED_ATTRIBS);
			gl.linkProgram(program);
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
				linkLog = gl.getProgramInfoLog(program) || "link failed";
				gl.deleteProgram(program);
				program = null;
			}
		}
		gl.deleteShader(v.shader);
		gl.deleteShader(f.shader);
		return { program, ok: !!program, vertexLog: v.log, fragmentLog: f.log, linkLog };
	}

	/** Links a program and records its uniforms and sampler units. */
	private build(result: TranspileResult, vs: string, fs: string, feedback?: string[]): { program: Program | null; outcome: CompileOutcome } {
		const gl = this.gl;
		const linked = this.link(vs, fs, feedback);
		if (!linked.program) return { program: null, outcome: linked };
		const program = linked.program;
		const locations = new Map<string, WebGLUniformLocation | null>();
		const samplers: Program["samplers"] = [];
		const samplerTypes = new Set<number>([
			gl.SAMPLER_2D,
			gl.SAMPLER_3D,
			gl.SAMPLER_CUBE,
			gl.SAMPLER_2D_ARRAY,
			gl.SAMPLER_2D_SHADOW,
			gl.SAMPLER_CUBE_SHADOW,
			gl.SAMPLER_2D_ARRAY_SHADOW,
			gl.INT_SAMPLER_2D,
			gl.INT_SAMPLER_3D,
			gl.INT_SAMPLER_CUBE,
			gl.INT_SAMPLER_2D_ARRAY,
			gl.UNSIGNED_INT_SAMPLER_2D,
			gl.UNSIGNED_INT_SAMPLER_3D,
			gl.UNSIGNED_INT_SAMPLER_CUBE,
			gl.UNSIGNED_INT_SAMPLER_2D_ARRAY,
		]);
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
		let unit = 0;
		for (let i = 0; i < count; i++) {
			const info = gl.getActiveUniform(program, i)!;
			const name = info.name.replace(/\[0\]$/, "");
			locations.set(name, gl.getUniformLocation(program, info.name));
			if (samplerTypes.has(info.type)) {
				for (let k = 0; k < info.size; k++) samplers.push({ name: info.size > 1 ? `${name}[${k}]` : name, type: info.type, unit: unit++ });
			}
		}
		gl.useProgram(program);
		for (const s of samplers) gl.uniform1i(gl.getUniformLocation(program, s.name), s.unit);
		return {
			program: { program, shaderType: result.shaderType!, render: result.render, uniforms: result.uniforms, locations, samplers },
			outcome: linked,
		};
	}

	/** Compiles a canvas_item / spatial shader. On failure the previous program keeps rendering. */
	compile(result: TranspileResult): CompileOutcome {
		const built = this.build(result, result.vertex!.code, result.fragment!.code);
		if (built.program) {
			this.clearProgram();
			this.current = built.program;
		}
		return built.outcome;
	}

	/** Compiles a particles shader (transform feedback). On failure the previous one keeps simulating. */
	compileParticles(result: TranspileResult): CompileOutcome {
		const built = this.build(result, result.particles!.code, PARTICLES_FRAGMENT, PARTICLE_OUTPUTS);
		if (built.program) {
			this.clearProgram();
			this.particleProgram = built.program;
		}
		return built.outcome;
	}

	/** Compiles the spatial shader that draws the particles. */
	compileDraw(result: TranspileResult): CompileOutcome {
		const built = this.build(result, result.vertex!.code, result.fragment!.code);
		if (built.program) {
			if (this.drawProgram) this.gl.deleteProgram(this.drawProgram.program);
			this.drawProgram = built.program;
		}
		return built.outcome;
	}

	clearProgram() {
		if (this.current) this.gl.deleteProgram(this.current.program);
		if (this.particleProgram) this.gl.deleteProgram(this.particleProgram.program);
		this.current = null;
		this.particleProgram = null;
	}

	/** Restarts the particle system on the next frame (Restart button, new amount, recompiled process shader). */
	restartParticles() {
		this.sim.restart = true;
	}

	addImage(path: string, bitmap: ImageBitmap) {
		this.images.set(path, bitmap);
		for (const key of [...this.textures.keys()]) {
			if (key.startsWith("image:" + path + ":")) {
				this.gl.deleteTexture(this.textures.get(key)!.texture);
				this.textures.delete(key);
			}
		}
	}

	hasImage(path: string): boolean {
		return this.images.has(path);
	}

	private texture(choice: TextureChoice, srgb: boolean): GpuTexture {
		const gl = this.gl;
		const image = choice.kind === "image" && choice.path ? this.images.get(choice.path) : undefined;
		const kind = (choice.kind === "image" ? (image ? "image" : "white") : choice.kind) as ProceduralKind | "image";
		const key = kind === "image" ? `image:${choice.path}:${srgb}` : `${kind}:${srgb}`;
		const hit = this.textures.get(key);
		if (hit) return hit;
		const texture = gl.createTexture()!;
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
		const internal = srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
		let width: number;
		let height: number;
		if (kind === "image") {
			gl.texImage2D(gl.TEXTURE_2D, 0, internal, gl.RGBA, gl.UNSIGNED_BYTE, image!);
			width = image!.width;
			height = image!.height;
		} else {
			const p: Pixels = procedural(kind);
			gl.texImage2D(gl.TEXTURE_2D, 0, internal, p.width, p.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, p.data);
			width = p.width;
			height = p.height;
		}
		gl.generateMipmap(gl.TEXTURE_2D);
		const entry = { texture, width, height };
		this.textures.set(key, entry);
		return entry;
	}

	private sampler(u: UniformInfo | undefined): WebGLSampler {
		const gl = this.gl;
		const filter = u?.hints.filter ?? "linear_mipmap";
		const repeat = u?.hints.repeat ?? false;
		const key = `${filter}:${repeat}`;
		let s = this.samplerObjects.get(key);
		if (!s) {
			s = gl.createSampler()!;
			const nearest = filter.startsWith("nearest");
			const mip = filter.includes("mipmap");
			gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
			gl.samplerParameteri(
				s,
				gl.TEXTURE_MIN_FILTER,
				mip ? (nearest ? gl.NEAREST_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR) : nearest ? gl.NEAREST : gl.LINEAR,
			);
			const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
			gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, wrap);
			gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, wrap);
			gl.samplerParameteri(s, gl.TEXTURE_WRAP_R, wrap);
			this.samplerObjects.set(key, s);
		}
		return s;
	}

	/** A 1x1 placeholder for sampler types the panel can't edit (3D, arrays, cubes, integer). */
	private dummy(type: number): { target: number; texture: WebGLTexture } {
		const gl = this.gl;
		const target =
			type === gl.SAMPLER_3D || type === gl.INT_SAMPLER_3D || type === gl.UNSIGNED_INT_SAMPLER_3D
				? gl.TEXTURE_3D
				: type === gl.SAMPLER_CUBE || type === gl.SAMPLER_CUBE_SHADOW || type === gl.INT_SAMPLER_CUBE || type === gl.UNSIGNED_INT_SAMPLER_CUBE
					? gl.TEXTURE_CUBE_MAP
					: type === gl.SAMPLER_2D_ARRAY || type === gl.SAMPLER_2D_ARRAY_SHADOW || type === gl.INT_SAMPLER_2D_ARRAY || type === gl.UNSIGNED_INT_SAMPLER_2D_ARRAY
						? gl.TEXTURE_2D_ARRAY
						: gl.TEXTURE_2D;
		let texture = this.dummies.get(type);
		if (texture) return { target, texture };
		texture = gl.createTexture()!;
		gl.bindTexture(target, texture);
		const isInt = ([gl.INT_SAMPLER_2D, gl.INT_SAMPLER_3D, gl.INT_SAMPLER_CUBE, gl.INT_SAMPLER_2D_ARRAY] as number[]).includes(type);
		const isUint = ([gl.UNSIGNED_INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_3D, gl.UNSIGNED_INT_SAMPLER_CUBE, gl.UNSIGNED_INT_SAMPLER_2D_ARRAY] as number[]).includes(type);
		const isShadow = ([gl.SAMPLER_2D_SHADOW, gl.SAMPLER_CUBE_SHADOW, gl.SAMPLER_2D_ARRAY_SHADOW] as number[]).includes(type);
		const [internal, format, pixelType, data] = isInt
			? [gl.RGBA8I, gl.RGBA_INTEGER, gl.BYTE, new Int8Array(4)]
			: isUint
				? [gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, new Uint8Array(4)]
				: isShadow
					? [gl.DEPTH_COMPONENT16, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, new Uint16Array([65535])]
					: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])];
		if (target === gl.TEXTURE_3D || target === gl.TEXTURE_2D_ARRAY) {
			gl.texImage3D(target, 0, internal, 1, 1, 1, 0, format, pixelType, data);
		} else if (target === gl.TEXTURE_CUBE_MAP) {
			for (let f = 0; f < 6; f++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, internal, 1, 1, 0, format, pixelType, data);
		} else gl.texImage2D(target, 0, internal, 1, 1, 0, format, pixelType, data);
		gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		if (isShadow) gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
		this.dummies.set(type, texture);
		return { target, texture };
	}

	private mesh(key: string, build: () => MeshData, instanced = false): GpuMesh {
		const hit = this.meshes.get(key);
		if (hit) return hit;
		const gl = this.gl;
		const data = build();
		const vao = gl.createVertexArray()!;
		gl.bindVertexArray(vao);
		const buffers: WebGLBuffer[] = [];
		const attribute = (location: number, values: number[], size: number) => {
			const b = gl.createBuffer()!;
			gl.bindBuffer(gl.ARRAY_BUFFER, b);
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
			gl.enableVertexAttribArray(location);
			gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
			buffers.push(b);
		};
		const vertexCount = data.positions.length / 3;
		attribute(0, data.positions, 3);
		attribute(1, data.normals, 3);
		attribute(2, data.tangents, 4);
		attribute(3, data.uvs, 2);
		attribute(4, data.uvs, 2);
		attribute(5, new Array(vertexCount * 4).fill(1), 4);
		const ib = gl.createBuffer()!;
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(data.indices), gl.STATIC_DRAW);
		buffers.push(ib);
		if (instanced) {
			if (!this.instanceBuffer) this.instanceBuffer = gl.createBuffer()!;
			gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
			// TRANSFORM columns, COLOR, CUSTOM, (velocity skipped), state
			[0, 1, 2, 3, 4, 5, 7].forEach((slot, k) => {
				gl.enableVertexAttribArray(6 + k);
				gl.vertexAttribPointer(6 + k, 4, gl.FLOAT, false, PARTICLE_FLOATS * 4, slot * 16);
				gl.vertexAttribDivisor(6 + k, 1);
			});
		}
		gl.bindVertexArray(null);
		const entry = { vao, count: data.indices.length, buffers };
		this.meshes.set(key, entry);
		return entry;
	}

	private dropMesh(key: string) {
		const m = this.meshes.get(key);
		if (!m) return;
		this.gl.deleteVertexArray(m.vao);
		m.buffers.forEach((b) => this.gl.deleteBuffer(b));
		this.meshes.delete(key);
	}

	private lastCanvasKey = "";

	private setUniform(loc: WebGLUniformLocation | null, type: string, v: number[]) {
		const gl = this.gl;
		if (!loc) return;
		switch (type) {
			case "float":
				return gl.uniform1fv(loc, v);
			case "vec2":
				return gl.uniform2fv(loc, v);
			case "vec3":
				return gl.uniform3fv(loc, v);
			case "vec4":
				return gl.uniform4fv(loc, v);
			case "int":
			case "bool":
				return gl.uniform1iv(loc, v.map(Math.round));
			case "ivec2":
			case "bvec2":
				return gl.uniform2iv(loc, v.map(Math.round));
			case "ivec3":
			case "bvec3":
				return gl.uniform3iv(loc, v.map(Math.round));
			case "ivec4":
			case "bvec4":
				return gl.uniform4iv(loc, v.map(Math.round));
			case "uint":
				return gl.uniform1uiv(loc, v.map((x) => Math.max(0, Math.round(x))));
			case "uvec2":
				return gl.uniform2uiv(loc, v.map((x) => Math.max(0, Math.round(x))));
			case "uvec3":
				return gl.uniform3uiv(loc, v.map((x) => Math.max(0, Math.round(x))));
			case "uvec4":
				return gl.uniform4uiv(loc, v.map((x) => Math.max(0, Math.round(x))));
			case "mat2":
				return gl.uniformMatrix2fv(loc, false, v);
			case "mat3":
				return gl.uniformMatrix3fv(loc, false, v);
			case "mat4":
				return gl.uniformMatrix4fv(loc, false, v);
		}
	}

	private frameSetup(inputs: FrameInputs): { width: number; height: number } {
		const gl = this.gl;
		const dpr = window.devicePixelRatio || 1;
		const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
		const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
		if (this.canvas.width !== width || this.canvas.height !== height) {
			this.canvas.width = width;
			this.canvas.height = height;
		}
		gl.viewport(0, 0, width, height);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.disable(gl.BLEND);
		gl.depthMask(true);
		const bg = inputs.background === "light" ? 0.86 : 0.12;
		gl.clearColor(bg, bg, bg, 1);
		gl.clearDepth(1);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		if (inputs.background === "checker") {
			gl.disable(gl.DEPTH_TEST);
			gl.disable(gl.CULL_FACE);
			gl.useProgram(this.backgroundProgram);
			gl.uniform1f(gl.getUniformLocation(this.backgroundProgram, "size"), 12 * dpr);
			gl.bindVertexArray(this.backgroundVao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		return { width, height };
	}

	private camera(inputs: FrameInputs, width: number, height: number) {
		const { yaw, pitch, distance } = inputs.camera;
		const eye: Vec3 = [distance * Math.cos(pitch) * Math.sin(yaw), distance * Math.sin(pitch), distance * Math.cos(pitch) * Math.cos(yaw)];
		const invView = cameraTransform(eye, [0, 0, 0], [0, 1, 0]);
		const view = invert(invView);
		const proj = perspective((50 * Math.PI) / 180, width / height, 0.05, 100);
		return { view, invView, proj };
	}

	private spatialUniforms(p: Program, inputs: FrameInputs, width: number, height: number, model: Mat4) {
		const gl = this.gl;
		const loc = (name: string) => p.locations.get(name) ?? null;
		const { view, invView, proj } = this.camera(inputs, width, height);
		gl.uniform1f(loc("_gd_time"), inputs.time);
		gl.uniform2f(loc("_gd_viewport_size"), width, height);
		gl.uniform4fv(loc("_gd_instance_custom"), inputs.instanceCustom);
		gl.uniformMatrix4fv(loc("_gd_model"), false, model);
		gl.uniformMatrix4fv(loc("_gd_view"), false, view);
		gl.uniformMatrix4fv(loc("_gd_inv_view"), false, invView);
		gl.uniformMatrix4fv(loc("_gd_projection"), false, proj);
		gl.uniformMatrix4fv(loc("_gd_inv_projection"), false, invert(proj));
		gl.uniform3fv(loc("_gd_light_direction"), LIGHT_DIRECTION);
		gl.uniform3fv(loc("_gd_light_color"), LIGHT_COLOR);
		gl.uniform3fv(loc("_gd_ambient"), AMBIENT);
		gl.uniform1i(loc("_gd_particles"), 0);
		return view;
	}

	/** Uploads the user's uniforms and binds textures. `prefix` selects the draw shader's values ("draw:"). */
	private userUniforms(p: Program, inputs: FrameInputs, linear: boolean, prefix = "") {
		const gl = this.gl;
		const loc = (name: string) => p.locations.get(name) ?? null;
		for (const u of p.uniforms) {
			if (u.type.includes("sampler")) continue;
			const value = inputs.values[prefix + u.name];
			if (!value) continue;
			let v = value;
			if (linear && u.hints.sourceColor && (u.type === "vec3" || u.type === "vec4")) {
				v = value.map((c, k) => (k < 3 ? srgbToLinear(c) : c));
			}
			this.setUniform(loc(u.glslName), u.type, v);
		}
		const byGlsl = new Map(p.uniforms.map((u) => [u.glslName, u]));
		for (const s of p.samplers) {
			gl.activeTexture(gl.TEXTURE0 + s.unit);
			const baseName = s.name.replace(/\[\d+\]$/, "");
			const u = byGlsl.get(baseName);
			if (s.type === gl.SAMPLER_2D && (u || baseName === "TEXTURE" || baseName === "NORMAL_TEXTURE" || baseName === "SPECULAR_SHININESS_TEXTURE")) {
				let choice: TextureChoice;
				if (u) choice = inputs.textures[prefix + u.name] ?? { kind: u.hints.defaultTexture ?? "white" };
				else if (baseName === "TEXTURE") choice = inputs.canvasTexture;
				else choice = { kind: baseName === "NORMAL_TEXTURE" ? "normal" : "white" };
				const tex = this.texture(choice, linear && !!u?.hints.sourceColor);
				gl.bindTexture(gl.TEXTURE_2D, tex.texture);
				gl.bindSampler(s.unit, this.sampler(u));
				if (baseName === "TEXTURE") gl.uniform2f(loc("_gd_texture_pixel_size"), 1 / tex.width, 1 / tex.height);
			} else {
				const d = this.dummy(s.type);
				gl.bindTexture(d.target, d.texture);
				gl.bindSampler(s.unit, null);
			}
		}
	}

	/** Sets blend/depth/cull state from the render modes and draws the mesh (instanced when `instances` > 0). */
	private drawMesh(p: Program, mesh: GpuMesh, instances = 0) {
		const gl = this.gl;
		const spatial = p.shaderType === "spatial";
		const r = p.render;
		if (spatial) {
			if (r.depthTest) gl.enable(gl.DEPTH_TEST);
			else gl.disable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LEQUAL);
			gl.depthMask(r.depthDraw === "always" || (r.depthDraw === "opaque" && !r.transparent));
		} else {
			gl.disable(gl.DEPTH_TEST);
			gl.depthMask(false);
		}
		if (r.transparent) {
			gl.enable(gl.BLEND);
			gl.blendEquation(r.blend === "sub" ? gl.FUNC_REVERSE_SUBTRACT : gl.FUNC_ADD);
			switch (r.blend) {
				case "add":
				case "sub":
					gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
					break;
				case "mul":
					gl.blendFunc(gl.DST_COLOR, gl.ZERO);
					break;
				case "premul_alpha":
					gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
					break;
				default:
					gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
			}
		} else gl.disable(gl.BLEND);

		gl.frontFace(gl.CCW);
		gl.bindVertexArray(mesh.vao);
		const draw = () =>
			instances > 0
				? gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0, instances)
				: gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
		if (!spatial || r.cull === "disabled") {
			gl.enable(gl.CULL_FACE);
			if (spatial && r.transparent && instances === 0) {
				// back faces first so a see-through closed mesh blends in a sensible order
				gl.cullFace(gl.FRONT);
				draw();
				gl.cullFace(gl.BACK);
				draw();
			} else {
				gl.disable(gl.CULL_FACE);
				draw();
			}
		} else {
			gl.enable(gl.CULL_FACE);
			gl.cullFace(r.cull === "front" ? gl.FRONT : gl.BACK);
			draw();
		}
		gl.bindVertexArray(null);
		for (const s of p.samplers) gl.bindSampler(s.unit, null);
	}

	render(inputs: FrameInputs) {
		if (inputs.particles) {
			this.renderParticles(inputs, inputs.particles);
			return;
		}
		const gl = this.gl;
		const { width, height } = this.frameSetup(inputs);
		const p = this.current;
		if (!p) return;
		gl.useProgram(p.program);
		const loc = (name: string) => p.locations.get(name) ?? null;
		const spatial = p.shaderType === "spatial";

		let mesh: GpuMesh;
		if (spatial) {
			this.spatialUniforms(p, inputs, width, height, identity());
			mesh = this.mesh(inputs.mesh, () => buildMesh(inputs.mesh));
		} else {
			gl.uniform1f(loc("_gd_time"), inputs.time);
			gl.uniform2f(loc("_gd_viewport_size"), width, height);
			gl.uniform4fv(loc("_gd_instance_custom"), inputs.instanceCustom);
			const screen: Mat4 = new Float32Array([2 / width, 0, 0, 0, 0, -2 / height, 0, 0, 0, 0, 1, 0, -1, 1, 0, 1]);
			let model: Mat4 = identity();
			let key: string;
			let build: () => MeshData;
			if (inputs.canvasFullscreen) {
				key = `canvas:full:${width}x${height}`;
				build = () => canvasQuad(0, 0, width, height);
			} else {
				const size = Math.round(Math.min(width, height) * 0.7 * inputs.spriteScale);
				key = `canvas:sprite:${size}`;
				build = () => canvasQuad(-size / 2, -size / 2, size / 2, size / 2);
				model = translation(Math.round(width / 2), Math.round(height / 2), 0);
			}
			if (key !== this.lastCanvasKey) {
				this.dropMesh(this.lastCanvasKey);
				this.lastCanvasKey = key;
			}
			mesh = this.mesh(key, build);
			gl.uniformMatrix4fv(loc("_gd_model"), false, model);
			gl.uniformMatrix4fv(loc("_gd_canvas_matrix"), false, identity());
			gl.uniformMatrix4fv(loc("_gd_screen_matrix"), false, multiply(screen, identity()));
		}
		this.userUniforms(p, inputs, spatial);
		this.drawMesh(p, mesh);
	}

	// ---- particles ----

	private allocate(amount: number) {
		const gl = this.gl;
		const sim = this.sim;
		sim.buffers.forEach((b) => gl.deleteBuffer(b));
		sim.vaos.forEach((v) => gl.deleteVertexArray(v));
		sim.buffers = [];
		sim.vaos = [];
		const zeros = new Float32Array(amount * PARTICLE_FLOATS);
		for (let i = 0; i < 2; i++) {
			const buffer = gl.createBuffer()!;
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(gl.ARRAY_BUFFER, zeros, gl.DYNAMIC_COPY);
			const vao = gl.createVertexArray()!;
			gl.bindVertexArray(vao);
			for (let k = 0; k < 8; k++) {
				gl.enableVertexAttribArray(k);
				gl.vertexAttribPointer(k, 4, gl.FLOAT, false, PARTICLE_FLOATS * 4, k * 16);
			}
			gl.bindVertexArray(null);
			sim.buffers.push(buffer);
			sim.vaos.push(vao);
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
		if (!sim.feedback) sim.feedback = gl.createTransformFeedback();
		sim.amount = amount;
		sim.source = 0;
		sim.data = zeros;
		sim.restart = true;
	}

	/** Emitter transform at system time t, and its velocity. */
	private emitterAt(e: EmitterSettings, t: number): { transform: Mat4; velocity: Vec3 } {
		if (e.motion !== "circle") return { transform: identity(), velocity: [0, 0, 0] };
		const radius = 1.2;
		const speed = 1.5;
		const a = t * speed;
		const forward: Vec3 = [-Math.sin(a), 0, Math.cos(a)];
		// +Z trails behind the motion, like an exhaust
		const z: Vec3 = [-forward[0], 0, -forward[2]];
		const x: Vec3 = [z[2], 0, -z[0]];
		const transform = new Float32Array([x[0], x[1], x[2], 0, 0, 1, 0, 0, z[0], z[1], z[2], 0, radius * Math.cos(a), 0, radius * Math.sin(a), 1]);
		return { transform, velocity: [forward[0] * radius * speed, 0, forward[2] * radius * speed] };
	}

	private step(inputs: FrameInputs, pf: ParticleFrame, p: Program) {
		const gl = this.gl;
		const sim = this.sim;
		const e = pf.emitter;
		const amount = Math.max(1, Math.floor(e.amount));
		const lifetime = Math.max(0.001, e.lifetime);
		if (sim.amount !== amount) this.allocate(amount);
		let delta = pf.dt * e.speedScale;
		const clear = sim.restart;
		if (clear) {
			sim.systemTime = 0;
			sim.prevPhase = 0;
			sim.seed = (Math.random() * 0xffffffff) >>> 0;
			sim.restart = false;
			if (delta <= 0) delta = 1e-4;
		}
		if (delta <= 0) return;
		if (e.oneShot && e.loopOneShot && sim.systemTime > lifetime * 2 + 0.4) {
			sim.systemTime = 0;
			sim.prevPhase = 0;
		}
		sim.systemTime += delta;
		const cycle = Math.floor(sim.systemTime / lifetime);
		const phase = sim.systemTime / lifetime - cycle;
		const emitter = this.emitterAt(e, sim.systemTime);

		gl.useProgram(p.program);
		const loc = (name: string) => p.locations.get(name) ?? null;
		gl.uniform1f(loc("_gd_time"), inputs.time);
		gl.uniform1f(loc("_gd_delta"), delta);
		gl.uniform1f(loc("_gd_lifetime"), lifetime);
		gl.uniform1f(loc("_gd_system_phase"), phase);
		gl.uniform1f(loc("_gd_prev_system_phase"), sim.prevPhase);
		gl.uniform1f(loc("_gd_explosiveness"), Math.min(1, Math.max(0, e.explosiveness)));
		gl.uniform1f(loc("_gd_randomness"), Math.min(1, Math.max(0, e.randomness)));
		gl.uniform1ui(loc("_gd_cycle"), cycle);
		gl.uniform1ui(loc("_gd_max_cycle"), e.oneShot ? 0 : 0xffffffff);
		gl.uniform1ui(loc("_gd_amount"), amount);
		gl.uniform1ui(loc("_gd_random_seed"), sim.seed);
		gl.uniform1i(loc("_gd_emitting"), 1);
		gl.uniform1i(loc("_gd_one_shot"), e.oneShot ? 1 : 0);
		gl.uniform1i(loc("_gd_clear"), clear ? 1 : 0);
		gl.uniformMatrix4fv(loc("_gd_emission_transform"), false, e.localCoords ? identity() : emitter.transform);
		gl.uniform3fv(loc("_gd_emitter_velocity"), emitter.velocity);
		this.userUniforms(p, inputs, true);
		sim.prevPhase = phase;

		const target = 1 - sim.source;
		gl.bindVertexArray(sim.vaos[sim.source]);
		gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, sim.feedback);
		gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, sim.buffers[target]);
		gl.enable(gl.RASTERIZER_DISCARD);
		gl.beginTransformFeedback(gl.POINTS);
		gl.drawArrays(gl.POINTS, 0, amount);
		gl.endTransformFeedback();
		gl.disable(gl.RASTERIZER_DISCARD);
		gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
		gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
		gl.bindVertexArray(null);
		for (const s of p.samplers) gl.bindSampler(s.unit, null);
		sim.source = target;

		gl.bindBuffer(gl.COPY_READ_BUFFER, sim.buffers[sim.source]);
		gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, sim.data);
		gl.bindBuffer(gl.COPY_READ_BUFFER, null);
	}

	/** Particle state after the last step (PARTICLE_FLOATS floats each), for tests and the stats line. */
	get particleData(): Float32Array {
		return this.sim.data;
	}

	get particleSystemTime(): number {
		return this.sim.systemTime;
	}

	private renderParticles(inputs: FrameInputs, pf: ParticleFrame) {
		const gl = this.gl;
		const { width, height } = this.frameSetup(inputs);
		const p = this.particleProgram;
		if (!p) return;
		this.step(inputs, pf, p);
		const draw = this.drawProgram;
		if (!draw || this.sim.amount === 0) return;

		const e = pf.emitter;
		const model = e.localCoords ? this.emitterAt(e, this.sim.systemTime).transform : identity();
		const data = this.sim.data;
		const n = this.sim.amount;
		const order = Array.from({ length: n }, (_, i) => i);
		const F = PARTICLE_FLOATS;
		if (e.drawOrder === 3) {
			const mv = multiply(this.camera(inputs, width, height).view, model);
			const depth = (i: number) => mv[2] * data[i * F + 12] + mv[6] * data[i * F + 13] + mv[10] * data[i * F + 14] + mv[14];
			const d = order.map(depth);
			order.sort((a, b) => d[a] - d[b]);
		} else if (e.drawOrder === 1 || e.drawOrder === 2) {
			const sign = e.drawOrder === 1 ? -1 : 1;
			order.sort((a, b) => sign * (data[a * F + 29] - data[b * F + 29]));
		}
		const sorted = new Float32Array(n * F);
		order.forEach((src, dst) => sorted.set(data.subarray(src * F, src * F + F), dst * F));

		const { kind, size } = pf.drawMesh;
		const mesh = this.mesh(`p:${kind}:${size.join(",")}`, () => scaleMesh(buildMesh(kind), kind, size), true);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, sorted, gl.STREAM_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);

		gl.useProgram(draw.program);
		this.spatialUniforms(draw, inputs, width, height, model);
		gl.uniform1i(draw.locations.get("_gd_particles") ?? null, 1);
		this.userUniforms(draw, inputs, true, "draw:");
		this.drawMesh(draw, mesh, n);
	}
}

/** Sizes a Godot-default primitive like the scene's draw pass mesh (QuadMesh/PlaneMesh size, SphereMesh radius+height, BoxMesh size). */
export function scaleMesh(m: MeshData, kind: MeshKind, size: number[]): MeshData {
	let s: Vec3 = [1, 1, 1];
	if (kind === "quad" && size.length >= 2) s = [size[0], size[1], 1];
	else if (kind === "plane" && size.length >= 2) s = [size[0] / 2, 1, size[1] / 2];
	else if (kind === "sphere" && size.length >= 2) s = [size[0] / 0.5, size[1], size[0] / 0.5];
	else if (kind === "cube" && size.length >= 3) s = [size[0], size[1], size[2]];
	return { ...m, positions: m.positions.map((v, i) => v * s[i % 3]) };
}
