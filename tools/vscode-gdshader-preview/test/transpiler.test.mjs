import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
	findShaders,
	glslangPath,
	glslangValidate,
	hasProject,
	projectRoot,
	transpileFile,
	readFile,
	transpileSource,
	transpiler,
} from "./helpers.mjs";

function assertNoGodotSyntax(code, label) {
	for (const pattern of transpiler.GODOT_ONLY_PATTERNS) {
		assert.doesNotMatch(code, pattern, `${label}: ${pattern} left in output`);
	}
}

/** Errors in a repo shader that all map to the user's own lines (a shader being edited) rather than to generated code. */
function sourceErrors(result) {
	if (!glslangPath()) return null;
	const found = [];
	for (const stage of result.particles ? ["particles"] : ["vertex", "fragment"]) {
		const log = glslangValidate(result[stage].code, stage === "particles" ? "vertex" : stage);
		if (!log) continue;
		const mapped = transpiler.mapGlslLog(log, result[stage].lineMap, "?", stage).filter((d) => !/compilation (terminated|errors)/.test(d.message));
		if (!mapped.length || mapped.some((d) => d.file === "?")) return null;
		found.push(...mapped.map((d) => `${path.relative(projectRoot, d.file)}:${d.line}: ${d.message}`));
	}
	return found.length ? found : null;
}

function assertCompiles(result, label) {
	assert.equal(result.fatal, undefined, `${label}: ${result.fatal}`);
	const errors = result.diagnostics.filter((d) => d.severity === "error");
	assert.deepEqual(errors, [], `${label}: transpile errors`);
	for (const stage of ["vertex", "fragment"]) {
		const source = result[stage];
		assert.ok(source, `${label}: no ${stage} stage`);
		assert.equal(source.lineMap.length, source.code.split("\n").length, `${label}: ${stage} line map length`);
		assertNoGodotSyntax(source.code, `${label} ${stage}`);
		if (glslangPath()) {
			const log = glslangValidate(source.code, stage);
			const mapped = transpiler.mapGlslLog(log, source.lineMap, "?", stage);
			assert.equal(log, "", `${label} ${stage} failed glslangValidator:\n${log}\n${JSON.stringify(mapped, null, 1)}`);
		}
	}
}

function assertParticlesCompile(result, label) {
	assert.equal(result.fatal, undefined, `${label}: ${result.fatal}`);
	assert.deepEqual(result.diagnostics.filter((d) => d.severity === "error"), [], `${label}: transpile errors`);
	assert.equal(result.vertex, undefined);
	const source = result.particles;
	assert.ok(source, `${label}: no particles stage`);
	assert.equal(source.lineMap.length, source.code.split("\n").length);
	assertNoGodotSyntax(source.code, `${label} particles`);
	for (const out of transpiler.PARTICLE_OUTPUTS) assert.match(source.code, new RegExp(`^out vec4 ${out};$`, "m"));
	if (glslangPath()) {
		const log = glslangValidate(source.code, "vertex");
		assert.equal(log, "", `${label} particles failed glslangValidator:\n${log}\n${JSON.stringify(transpiler.mapGlslLog(log, source.lineMap, "?", "particles"), null, 1)}`);
		assert.equal(glslangValidate(transpiler.PARTICLES_FRAGMENT, "fragment"), "");
	}
}

describe("repo shaders", { skip: !hasProject && "project.godot not found" }, () => {
	for (const file of findShaders()) {
		const label = path.relative(projectRoot, file);
		it(label, (t) => {
			const result = transpileFile(file);
			const own = sourceErrors(result);
			if (own) {
				t.skip(`the shader itself has errors (mapped to its own lines): ${own.join("; ")}`);
				return;
			}
			if (result.shaderType === "particles") assertParticlesCompile(result, label);
			else assertCompiles(result, label);
		});
	}

	it("toon_light.gdshaderinc is included by toon.gdshader and light() is called", () => {
		const result = transpileFile(path.join(projectRoot, "assets/shaders/toon.gdshader"));
		assert.ok(result.includes.some((f) => f.endsWith("toon_light.gdshaderinc")));
		assert.match(result.fragment.code, /void light\(\)/);
		assert.match(result.fragment.code, /^\tlight\(\);$/m);
		assert.ok(result.uniforms.some((u) => u.name === "shade_softness" && u.origin.file.endsWith("toon_light.gdshaderinc")));
		// light() lines map back to the include file
		const lightLine = result.fragment.code.split("\n").findIndex((l) => l.includes("DIFFUSE_LIGHT +="));
		const origin = result.fragment.lineMap[lightLine];
		assert.ok(origin.file.endsWith("toon_light.gdshaderinc"));
		assert.equal(origin.line, 8);
	});

	it("rpg_smoke: instance custom billboard and fwidth stay in the fragment stage", () => {
		const result = transpileFile(path.join(projectRoot, "skills/rpg/rpg_smoke.gdshader"));
		assert.equal(result.render.unshaded, true);
		assert.equal(result.render.cull, "disabled");
		assert.equal(result.render.transparent, true);
		assert.doesNotMatch(result.vertex.code, /fwidth/);
		assert.match(result.vertex.code, /out mat2 _gdv_spin_rotation;/);
		assert.match(result.fragment.code, /in mat2 _gdv_spin_rotation;/);
		const noise = result.uniforms.find((u) => u.name === "noise_texture");
		assert.equal(noise.hints.defaultTexture, "fbm");
		assert.equal(noise.hints.repeat, true);
		assert.equal(noise.group, "shape");
		const lightColor = result.uniforms.find((u) => u.name === "light_color");
		assert.deepEqual(lightColor.defaultValue, [1.0, 0.97, 0.92]);
		assert.equal(lightColor.hints.sourceColor, true);
		assert.deepEqual(result.uniforms.find((u) => u.name === "cutoff").hints.range, { min: 0, max: 1, step: undefined });
	});

	it("rpg_shockwave / rpg_dome: instance uniforms become plain uniforms with defaults", () => {
		for (const name of ["rpg_shockwave", "rpg_dome"]) {
			const result = transpileFile(path.join(projectRoot, `skills/rpg/${name}.gdshader`));
			const elapsed = result.uniforms.find((u) => u.name === "spread_speed");
			assert.equal(elapsed.scope, "instance");
			assert.deepEqual(elapsed.defaultValue, [5]);
			assert.match(result.fragment.code, /^uniform float spread_speed;/m);
		}
	});
});

describe("transpiler", () => {
	it("reports sky and fog shaders as unsupported", () => {
		const result = transpileSource("shader_type sky;\nvoid sky() {}\n");
		assert.match(result.fatal, /can't be previewed/);
		assert.equal(result.vertex, undefined);
	});

	it("reports a missing shader_type", () => {
		const result = transpileSource("void fragment() {}\n");
		assert.ok(result.fatal);
		assert.equal(result.diagnostics[0].severity, "error");
	});

	it("handles an empty fragment() and no vertex()", () => {
		assertCompiles(transpileSource("shader_type spatial;\nvoid fragment() {\n}\n"), "empty");
		assertCompiles(transpileSource("shader_type canvas_item;\n"), "nothing");
	});

	it("parses hints, groups, enums and defaults", () => {
		const result = transpileSource(`shader_type canvas_item;
group_uniforms a.b;
uniform float f : hint_range(-1.0, 2, 0.5) = -PI / 2.0;
uniform int mode : hint_enum("Off", "On") = 1;
uniform vec4 tint : source_color = vec4(0.5);
uniform mat3 m = mat3(2.0);
group_uniforms;
global uniform vec3 g;
uniform sampler2D tex : hint_normal, filter_nearest, repeat_disable;
uniform bool flag = true;
uniform ivec2 cells = ivec2(3, 4);
`);
		assertCompiles(result, "hints");
		const u = Object.fromEntries(result.uniforms.map((x) => [x.name, x]));
		assert.deepEqual(u.f.hints.range, { min: -1, max: 2, step: 0.5 });
		assert.ok(Math.abs(u.f.defaultValue[0] + Math.PI / 2) < 1e-9);
		assert.equal(u.f.group, "a.b");
		assert.deepEqual(u.mode.hints.enumNames, ["Off", "On"]);
		assert.deepEqual(u.tint.defaultValue, [0.5, 0.5, 0.5, 0.5]);
		assert.deepEqual(u.m.defaultValue, [2, 0, 0, 0, 2, 0, 0, 0, 2]);
		assert.equal(u.g.scope, "global");
		assert.equal(u.g.group, undefined);
		assert.equal(u.tex.hints.defaultTexture, "normal");
		assert.equal(u.tex.hints.filter, "nearest");
		assert.equal(u.tex.hints.repeat, false);
		assert.deepEqual(u.flag.defaultValue, [1]);
		assert.deepEqual(u.cells.defaultValue, [3, 4]);
	});

	it("passes varyings with interpolation qualifiers between stages", () => {
		const result = transpileSource(`shader_type spatial;
varying flat int id;
varying smooth vec3 p;
varying float arr[2];
void vertex() { id = 3; p = VERTEX; arr[0] = 1.0; arr[1] = 2.0; }
void fragment() { ALBEDO = p * float(id) * arr[1]; }
`);
		assertCompiles(result, "varyings");
		assert.match(result.vertex.code, /flat out int _gdv_id;/);
		assert.match(result.fragment.code, /flat in int _gdv_id;/);
		assert.match(result.fragment.code, /^\tp = _gdv_p;$/m);
	});

	it("renames GLSL reserved words and converts brace initializers", () => {
		const result = transpileSource(`shader_type canvas_item;
uniform float sample = 1.0;
const float weights[3] = {0.25, 0.5, 0.25};
float filter(float input) { return input * sample; }
void fragment() {
	float local[2] = {1.0, 2.0};
	COLOR.rgb = vec3(filter(weights[1]) + local[0]);
}
`);
		assertCompiles(result, "reserved");
		assert.equal(result.uniforms[0].glslName, "_r_sample");
		assert.match(result.fragment.code, /float\[\]\(0\.25, 0\.5, 0\.25\)/);
	});

	it("uses POSITION and MODELVIEW_MATRIX when vertex() writes them", () => {
		const withPosition = transpileSource("shader_type spatial;\nvoid vertex() { POSITION = vec4(VERTEX, 1.0); }\n");
		assertCompiles(withPosition, "position");
		assert.match(withPosition.vertex.code, /gl_Position = POSITION;/);
		const without = transpileSource("shader_type spatial;\nvoid vertex() { MODELVIEW_MATRIX = VIEW_MATRIX; }\n");
		assert.match(without.vertex.code, /gl_Position = PROJECTION_MATRIX \* vec4\(VERTEX, 1\.0\);/);
		assert.match(without.vertex.code, /VERTEX = \(MODELVIEW_MATRIX \* vec4\(VERTEX, 1\.0\)\)\.xyz;/);
	});

	it("resolves res:// and relative includes and maps their lines", () => {
		const inc = path.join(projectRoot, "virtual/lib/inc.gdshaderinc");
		const inner = path.join(projectRoot, "virtual/lib/inner.gdshaderinc");
		const result = transpileSource('shader_type spatial;\n#include "res://virtual/lib/inc.gdshaderinc"\nvoid fragment() { ALBEDO = vec3(helper()); }\n', {
			[inc]: '// comment\n#include "inner.gdshaderinc"\nfloat helper() { return inner(); }\n',
			[inner]: "float inner() {\n\treturn 0.5;\n}\n",
		});
		assertCompiles(result, "includes");
		assert.deepEqual(result.includes, [inc, inner]);
		const lines = result.fragment.code.split("\n");
		const at = lines.findIndex((l) => l.includes("return 0.5"));
		assert.deepEqual(result.fragment.lineMap[at], { file: inner, line: 2 });
	});

	it("reports a missing include on the include line", () => {
		const result = transpileSource('shader_type spatial;\n\n#include "res://nope.gdshaderinc"\n');
		const error = result.diagnostics.find((d) => d.severity === "error");
		assert.equal(error.line, 3);
		assert.match(error.message, /Can't read #include/);
	});

	it("maps GLSL compiler errors back to source lines", () => {
		const result = transpileSource("shader_type spatial;\n\nvoid fragment() {\n\tALBEDO = vec3(nope);\n}\n");
		const lines = result.fragment.code.split("\n");
		const at = lines.findIndex((l) => l.includes("nope")) + 1;
		const diags = transpiler.mapGlslLog(`ERROR: 0:${at}: 'nope' : undeclared identifier\nERROR: 0:2: generated\n`, result.fragment.lineMap, "/x.gdshader", "fragment");
		assert.equal(diags[0].line, 4);
		assert.equal(diags[0].file, result.vertex.lineMap.find(Boolean).file);
		assert.equal(diags[1].file, "/x.gdshader");
		if (glslangPath()) {
			const log = glslangValidate(result.fragment.code, "fragment");
			const mapped = transpiler.mapGlslLog(log, result.fragment.lineMap, "/x.gdshader", "fragment");
			assert.ok(mapped.some((d) => d.line === 4 && /nope/.test(d.message)), JSON.stringify(mapped));
		}
	});

	it("honours render modes", () => {
		const result = transpileSource("shader_type spatial;\nrender_mode blend_add, cull_front, depth_draw_never, unshaded;\nvoid fragment() { ALBEDO = vec3(1.0); }\n");
		assert.deepEqual(
			{ ...result.render },
			{ unshaded: true, cull: "front", blend: "add", depthDraw: "never", depthTest: true, transparent: true },
		);
		const lit = transpileSource("shader_type spatial;\nvoid fragment() { ALBEDO = vec3(1.0); }\n");
		assert.equal(lit.render.transparent, false);
		assert.match(lit.fragment.code, /DIFFUSE_LIGHT \+= LIGHT_COLOR \* _gd_ndotl/);
	});
});

describe("language coverage", () => {
	it("compiles structs, overloads, prototypes, macros, switch, arrays and fragment-to-light varyings", () => {
		const result = transpileSource(`shader_type spatial;
render_mode world_vertex_coords;
#define SCALE 2.0
struct Wave { float height; vec2 dir; };
uniform float heights[3] = {0.1, 0.2, 0.3};
uniform int steps : hint_range(0, 10) = 5;
uniform vec4 tint : source_color;
const vec3 UP = vec3(0.0, 1.0, 0.0);
varying float lit_boost;
float wave(Wave w, vec2 p);
float wave(Wave w, vec2 p) { return w.height * sin(dot(w.dir, p) * SCALE + TIME); }
float wave(float h) { return h; }
void vertex() {
	Wave w = Wave(heights[1], vec2(1.0, 0.0));
	VERTEX += UP * wave(w, VERTEX.xz) + wave(0.0);
}
void fragment() {
	float acc = 0.0;
	for (int i = 0; i < steps; i++) {
		switch (i % 3) {
			case 0: acc += 0.1; break;
			default: acc += 0.05;
		}
	}
	#ifdef SCALE
	if (acc > 10.0) discard;
	#endif
	ALBEDO = tint.rgb * acc;
	lit_boost = 2.0;
}
void light() {
	DIFFUSE_LIGHT += max(dot(NORMAL, LIGHT), 0.0) * LIGHT_COLOR * lit_boost * ATTENUATION;
	SPECULAR_LIGHT += vec3(0.0);
}
`);
		assertCompiles(result, "coverage");
		assert.deepEqual(result.uniforms.find((u) => u.name === "heights").defaultValue, [0.1, 0.2, 0.3]);
		assert.match(result.vertex.code, /VERTEX = \(MODEL_MATRIX \* vec4\(VERTEX, 1\.0\)\)\.xyz;/);
	});

	it("canvas_item: ignores light() with a warning and handles skip_vertex_transform", () => {
		const result = transpileSource(`shader_type canvas_item;
render_mode skip_vertex_transform, blend_add;
void vertex() { VERTEX = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy; }
void fragment() { COLOR = texture(TEXTURE, UV) * vec4(SCREEN_UV, 0.0, 1.0); }
void light() { LIGHT = vec4(1.0); }
`);
		assertCompiles(result, "canvas light");
		assert.ok(result.diagnostics.some((d) => /light\(\) isn't previewed/.test(d.message)));
		assert.doesNotMatch(result.fragment.code, /void light/);
		assert.equal(result.render.blend, "add");
		assert.equal(result.usesScreen, true);
	});
});

describe("particles stage", () => {
	it("runs start() on restart and process() while active, integrating VELOCITY", () => {
		const result = transpileSource(`shader_type particles;
uniform float speed : hint_range(0.0, 10.0) = 2.0;
uint hash(uint x) { return x * 747796405u; }
void start() {
	uint seed = hash(NUMBER + RANDOM_SEED);
	TRANSFORM = EMISSION_TRANSFORM;
	VELOCITY = vec3(0.0, 0.0, speed) + float(seed % 7u) * 0.01;
	CUSTOM = vec4(0.0);
}
void process() {
	CUSTOM.y += DELTA / LIFETIME;
	if (RESTART) COLOR = vec4(1.0, 0.5, 0.0, 1.0);
	if (CUSTOM.y > 1.0) ACTIVE = false;
}
`);
		assertParticlesCompile(result, "particles");
		const code = result.particles.code;
		assert.match(code, /^\tif \(_gd_restart\) start\(\);$/m);
		assert.match(code, /^\tif \(ACTIVE\) process\(\);$/m);
		assert.match(code, /^\tif \(ACTIVE\) TRANSFORM\[3\]\.xyz \+= VELOCITY \* DELTA;$/m);
		assert.match(code, /^\t\tCOLOR = vec4\(1\.0\);$/m);
		assert.deepEqual(result.uniforms.map((u) => u.name), ["speed"]);
	});

	it("honours disable_velocity and keep_data, and works without start()", () => {
		const result = transpileSource("shader_type particles;\nrender_mode disable_velocity, keep_data;\nvoid process() { TRANSFORM[3].x += DELTA; }\n");
		assertParticlesCompile(result, "modes");
		assert.doesNotMatch(result.particles.code, /VELOCITY \* DELTA/);
		assert.doesNotMatch(result.particles.code, /\tTRANSFORM = mat4\(1\.0\);/);
		assert.doesNotMatch(result.particles.code, /start\(\);/);
	});

	it("maps errors in process() to source lines and warns about varyings", () => {
		const result = transpileSource("shader_type particles;\nvarying float v;\nvoid process() {\n\tCOLOR = nope;\n}\n");
		assert.ok(result.diagnostics.some((d) => /Varyings/.test(d.message) && d.line === 2));
		if (glslangPath()) {
			const log = glslangValidate(result.particles.code, "vertex");
			const mapped = transpiler.mapGlslLog(log, result.particles.lineMap, "?", "particles");
			assert.ok(mapped.some((d) => d.line === 4 && /nope/.test(d.message)), JSON.stringify(mapped));
		}
	});
});

describe("scene lookup", { skip: !hasProject && "project.godot not found" }, () => {
	it("finds rpg_rocket.tscn's GPUParticles3D, its draw pass and parameters", () => {
		const shader = path.join(projectRoot, "skills/rpg/rpg_rocket.gdshader");
		const scene = path.join(projectRoot, "skills/rpg/rpg_rocket.tscn");
		const setup = transpiler.findParticleSetup(shader, projectRoot, [scene], readFile);
		assert.ok(setup);
		assert.equal(setup.node, "GPUParticles3D");
		assert.deepEqual(setup.emitter, { amount: 196, lifetime: 1.25, oneShot: false, explosiveness: 0, randomness: 0, speedScale: 1, localCoords: false, drawOrder: 3 });
		assert.deepEqual(setup.drawMesh, { kind: "quad", size: [0.4, 0.4] });
		assert.equal(setup.drawShader, path.join(projectRoot, "skills/rpg/rpg_smoke.gdshader"));
		assert.deepEqual(setup.processParams.spread, { value: [0.800000038] });
		assert.deepEqual(setup.processParams.smoke_color, { value: [0.5, 0.5, 0.5, 0.5] });
		assert.deepEqual(setup.drawParams.noise_texture, { texture: "fbm" });
		assert.deepEqual(setup.drawParams.edge_softness, { value: [0.25] });
		assert.equal(transpiler.findParticleSetup(path.join(projectRoot, "skills/rpg/rpg_explosion.gdshader"), projectRoot, [scene], readFile), null);
	});

	it("parses multi-line values, Godot defaults and resources in .tres files", () => {
		const root = path.join(projectRoot, "virtual");
		const files = {
			[path.join(root, "a.tscn")]: `[gd_scene format=3]
[ext_resource type="Shader" path="res://virtual/p.gdshader" id="1"]
[ext_resource type="Material" path="res://virtual/draw.tres" id="2"]
[sub_resource type="ShaderMaterial" id="pm"]
shader = ExtResource("1")
shader_parameter/curve = PackedFloat32Array(1, 2,
3, 4)
shader_parameter/on = true
[sub_resource type="SphereMesh" id="m"]
radius = 0.25
[node name="Root" type="Node3D"]
[node name="Sparks" type="GPUParticles3D" parent="."]
one_shot = true
explosiveness = 1.0
process_material = SubResource("pm")
draw_pass_1 = SubResource("m")
material_override = ExtResource("2")
`,
			[path.join(root, "draw.tres")]: `[gd_resource type="ShaderMaterial" format=3]
[ext_resource type="Shader" path="res://virtual/d.gdshader" id="1"]
[resource]
shader = ExtResource("1")
shader_parameter/tint = Color(1, 0, 0, 1)
`,
		};
		const setup = transpiler.findParticleSetup(path.join(root, "p.gdshader"), projectRoot, [path.join(root, "a.tscn")], (f) => files[f] ?? null);
		assert.equal(setup.node, "Sparks");
		assert.equal(setup.emitter.amount, 8);
		assert.equal(setup.emitter.lifetime, 1);
		assert.equal(setup.emitter.oneShot, true);
		assert.equal(setup.emitter.explosiveness, 1);
		assert.deepEqual(setup.drawMesh, { kind: "sphere", size: [0.25, 1] });
		assert.equal(setup.drawShader, path.join(root, "d.gdshader"));
		assert.deepEqual(setup.drawParams.tint, { value: [1, 0, 0, 1] });
		assert.deepEqual(setup.processParams.on, { value: [1] });
	});
});

describe("evaluateConstant", () => {
	const ev = transpiler.evaluateConstant;
	it("evaluates constructors and arithmetic", () => {
		assert.deepEqual(ev("vec3(1.0, 0.97, 0.92)"), [1, 0.97, 0.92]);
		assert.deepEqual(ev("vec4(vec2(1.0), 2.0, 3.0)"), [1, 1, 2, 3]);
		assert.deepEqual(ev("-vec2(1, 2) * 2.0"), [-2, -4]);
		assert.deepEqual(ev("1.0f"), [1]);
		assert.equal(ev("foo(1.0)"), null);
	});
});
