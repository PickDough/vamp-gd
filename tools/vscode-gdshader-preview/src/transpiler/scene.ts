import * as path from "path";

/** A value from a .tscn/.tres property. */
export type Variant = number[] | string | { ref: "SubResource" | "ExtResource"; id: string } | null;

interface Section {
	kind: string;
	attrs: Record<string, string>;
	props: Record<string, string>;
}

export interface ParsedResourceFile {
	file: string;
	ext: Map<string, { type: string; path: string }>;
	sub: Map<string, Section>;
	/** The [resource] section of a .tres. */
	resource?: Section;
	nodes: Section[];
}

/** A resource reached from a scene: its section and the file whose ids it uses. */
interface Resolved {
	file: ParsedResourceFile;
	section?: Section;
	/** For ExtResource to a non-.tres file (shaders, images): absolute path. */
	path?: string;
	type: string;
}

export type ParamValue = { value: number[] } | { texture: string };

export interface ParticleSetup {
	/** Scene / resource file the setup came from (absolute). */
	scene: string;
	node: string;
	emitter: {
		amount: number;
		lifetime: number;
		oneShot: boolean;
		explosiveness: number;
		randomness: number;
		speedScale: number;
		localCoords: boolean;
		drawOrder: number;
	};
	processParams: Record<string, ParamValue>;
	/** Draw pass mesh, or null when it isn't a Quad/Plane/Sphere/Box mesh (`meshType` says what it was). */
	drawMesh: { kind: "quad" | "plane" | "sphere" | "cube"; size: number[] } | null;
	meshType: string | null;
	/** Absolute path of the draw pass material's shader, or null (StandardMaterial3D, no material). */
	drawShader: string | null;
	drawMaterialType: string | null;
	drawParams: Record<string, ParamValue>;
}

/** GPUParticles3D defaults (Godot 4). */
export const GPU_PARTICLES_DEFAULTS: ParticleSetup["emitter"] = {
	amount: 8,
	lifetime: 1,
	oneShot: false,
	explosiveness: 0,
	randomness: 0,
	speedScale: 1,
	localCoords: false,
	drawOrder: 0,
};

function parseAttrs(header: string): Record<string, string> {
	const attrs: Record<string, string> = {};
	const re = /(\w+)=("(?:[^"\\]|\\.)*"|[^\s\]]+)/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(header))) attrs[m[1]] = m[2].startsWith('"') ? m[2].slice(1, -1) : m[2];
	return attrs;
}

function balanced(value: string): boolean {
	let depth = 0;
	let inString = false;
	for (let i = 0; i < value.length; i++) {
		const c = value[i];
		if (inString) {
			if (c === "\\") i++;
			else if (c === '"') inString = false;
		} else if (c === '"') inString = true;
		else if ("([{".includes(c)) depth++;
		else if (")]}".includes(c)) depth--;
	}
	return depth <= 0 && !inString;
}

export function parseResourceFile(file: string, text: string): ParsedResourceFile {
	const out: ParsedResourceFile = { file, ext: new Map(), sub: new Map(), nodes: [] };
	let current: Section | null = null;
	const lines = text.split(/\r?\n/);
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const header = /^\[(\w+)\s*(.*)\]\s*$/.exec(line);
		if (header) {
			current = { kind: header[1], attrs: parseAttrs(header[2]), props: {} };
			if (current.kind === "ext_resource") out.ext.set(current.attrs.id, { type: current.attrs.type, path: current.attrs.path });
			else if (current.kind === "sub_resource") out.sub.set(current.attrs.id, current);
			else if (current.kind === "resource") out.resource = current;
			else if (current.kind === "node") out.nodes.push(current);
			continue;
		}
		const prop = /^([\w/.:-]+)\s*=\s*(.*)$/.exec(line);
		if (prop && current) {
			let value = prop[2];
			while (!balanced(value) && i + 1 < lines.length) value += "\n" + lines[++i];
			current.props[prop[1]] = value.trim();
		}
	}
	return out;
}

export function parseVariant(raw: string | undefined): Variant {
	if (raw === undefined) return null;
	const v = raw.trim();
	if (v === "true") return [1];
	if (v === "false") return [0];
	if (/^-?[\d.]+(e[-+]?\d+)?$/i.test(v)) return [Number(v)];
	const ref = /^(SubResource|ExtResource)\(\s*"([^"]+)"\s*\)$/.exec(v);
	if (ref) return { ref: ref[1] as "SubResource" | "ExtResource", id: ref[2] };
	const ctor = /^(Color|Vector[234]i?|Quaternion|Plane)\((.*)\)$/s.exec(v);
	if (ctor) return ctor[2].split(",").map((x) => Number(x.trim()));
	if (v.startsWith('"')) return v.slice(1, -1);
	return null;
}

export function resToPath(res: string, projectRoot: string): string {
	return res.startsWith("res://") ? path.join(projectRoot, res.slice(6)) : res;
}

class Resolver {
	private cache = new Map<string, ParsedResourceFile | null>();
	constructor(
		private projectRoot: string,
		private readFile: (file: string) => string | null,
	) {}

	load(file: string): ParsedResourceFile | null {
		if (!this.cache.has(file)) {
			const text = this.readFile(file);
			this.cache.set(file, text === null ? null : parseResourceFile(file, text));
		}
		return this.cache.get(file)!;
	}

	resolve(from: ParsedResourceFile, variant: Variant): Resolved | null {
		if (!variant || typeof variant !== "object" || Array.isArray(variant)) return null;
		if (variant.ref === "SubResource") {
			const section = from.sub.get(variant.id);
			return section ? { file: from, section, type: section.attrs.type } : null;
		}
		const ext = from.ext.get(variant.id);
		if (!ext) return null;
		const abs = resToPath(ext.path, this.projectRoot);
		if (abs.endsWith(".tres") || abs.endsWith(".res")) {
			const parsed = this.load(abs);
			if (parsed?.resource) return { file: parsed, section: parsed.resource, type: parsed.resource.attrs.type ?? ext.type };
		}
		return { file: from, path: abs, type: ext.type };
	}

	/** Absolute path of a ShaderMaterial's shader. */
	shaderOf(material: Resolved | null): string | null {
		if (!material?.section) return null;
		return this.resolve(material.file, parseVariant(material.section.props.shader))?.path ?? null;
	}

	params(material: Resolved | null): Record<string, ParamValue> {
		const out: Record<string, ParamValue> = {};
		if (!material?.section) return out;
		for (const [key, raw] of Object.entries(material.section.props)) {
			if (!key.startsWith("shader_parameter/")) continue;
			const name = key.slice("shader_parameter/".length);
			const v = parseVariant(raw);
			if (Array.isArray(v)) out[name] = { value: v };
			else if (v && typeof v === "object") {
				const r = this.resolve(material.file, v);
				if (r?.type?.startsWith("NoiseTexture")) out[name] = { texture: "fbm" };
				else if (r?.path && /\.(png|jpe?g|webp|bmp|gif)$/i.test(r.path)) out[name] = { texture: r.path };
			}
		}
		return out;
	}
}

/**
 * Looks through the given scene/resource files for a GPUParticles3D whose process_material uses `shaderFile`,
 * and returns its emitter settings, draw pass mesh and material.
 */
export function findParticleSetup(
	shaderFile: string,
	projectRoot: string,
	candidates: string[],
	readFile: (file: string) => string | null,
): ParticleSetup | null {
	const resolver = new Resolver(projectRoot, readFile);
	for (const file of candidates) {
		const parsed = resolver.load(file);
		if (!parsed) continue;
		for (const node of parsed.nodes) {
			if (node.attrs.type !== "GPUParticles3D") continue;
			const processMaterial = resolver.resolve(parsed, parseVariant(node.props.process_material));
			if (resolver.shaderOf(processMaterial) !== shaderFile) continue;
			const num = (key: string, fallback: number) => {
				const v = parseVariant(node.props[key]);
				return Array.isArray(v) ? v[0] : fallback;
			};
			const d = GPU_PARTICLES_DEFAULTS;
			const setup: ParticleSetup = {
				scene: file,
				node: node.attrs.name ?? "GPUParticles3D",
				emitter: {
					amount: num("amount", d.amount),
					lifetime: num("lifetime", d.lifetime),
					oneShot: !!num("one_shot", 0),
					explosiveness: num("explosiveness", d.explosiveness),
					randomness: num("randomness", d.randomness),
					speedScale: num("speed_scale", d.speedScale),
					localCoords: !!num("local_coords", 0),
					drawOrder: num("draw_order", d.drawOrder),
				},
				processParams: resolver.params(processMaterial),
				drawMesh: null,
				meshType: null,
				drawShader: null,
				drawMaterialType: null,
				drawParams: {},
			};
			const mesh = resolver.resolve(parsed, parseVariant(node.props.draw_pass_1));
			if (mesh?.section) {
				setup.meshType = mesh.type;
				const p = mesh.section.props;
				const vec = (key: string, fallback: number[]) => {
					const v = parseVariant(p[key]);
					return Array.isArray(v) ? v : fallback;
				};
				if (mesh.type === "QuadMesh") setup.drawMesh = { kind: "quad", size: vec("size", [1, 1]) };
				else if (mesh.type === "PlaneMesh") setup.drawMesh = { kind: "plane", size: vec("size", [2, 2]) };
				else if (mesh.type === "SphereMesh") setup.drawMesh = { kind: "sphere", size: [vec("radius", [0.5])[0], vec("height", [1])[0]] };
				else if (mesh.type === "BoxMesh") setup.drawMesh = { kind: "cube", size: vec("size", [1, 1, 1]) };
				const material =
					resolver.resolve(parsed, parseVariant(node.props.material_override)) ?? resolver.resolve(mesh.file, parseVariant(p.material));
				if (material) {
					setup.drawMaterialType = material.type;
					setup.drawShader = resolver.shaderOf(material);
					setup.drawParams = resolver.params(material);
				}
			}
			return setup;
		}
	}
	return null;
}
