import type { RenderState } from "./types";

export interface Varying {
	name: string;
	/** "[3]" for arrays, else "". */
	arraySuffix: string;
}

/** What the generated header and main() need to know about the user's shader. */
export interface StageContext {
	shaderType: "canvas_item" | "spatial";
	modes: Set<string>;
	render: RenderState;
	hasVertex: boolean;
	hasFragment: boolean;
	/** light() is defined and will be called (spatial, not unshaded). */
	callLight: boolean;
	/** Identifiers used anywhere in vertex() / fragment() / light(). */
	vertexIds: Set<string>;
	fragmentIds: Set<string>;
	lightIds: Set<string>;
	varyings: Varying[];
}

/** Output of the generator; user code goes between header and footer. */
export interface Wrapped {
	header: string;
	footer: string;
}

const PRECISION = [
	"precision highp float;",
	"precision highp int;",
	...[
		"sampler2D",
		"sampler3D",
		"samplerCube",
		"sampler2DArray",
		"sampler2DShadow",
		"samplerCubeShadow",
		"sampler2DArrayShadow",
		"isampler2D",
		"isampler3D",
		"isamplerCube",
		"isampler2DArray",
		"usampler2D",
		"usampler3D",
		"usamplerCube",
		"usampler2DArray",
	].map((t) => `precision highp ${t};`),
];

const COMMON = [
	"#define fma(a, b, c) ((a) * (b) + (c))",
	"const float PI = 3.1415926535897932;",
	"const float TAU = 6.2831853071795864;",
	"const float E = 2.7182818284590452;",
	"uniform float _gd_time;",
	"uniform vec2 _gd_viewport_size;",
	"uniform vec4 _gd_instance_custom;",
	"uniform mat4 _gd_model;",
];

const FRAGMENT_ONLY = [
	"#define dFdxCoarse dFdx",
	"#define dFdxFine dFdx",
	"#define dFdyCoarse dFdy",
	"#define dFdyFine dFdy",
	"#define fwidthCoarse fwidth",
	"#define fwidthFine fwidth",
];

const SPATIAL_UNIFORMS = [
	"uniform mat4 _gd_view;",
	"uniform mat4 _gd_inv_view;",
	"uniform mat4 _gd_projection;",
	"uniform mat4 _gd_inv_projection;",
	"uniform vec3 _gd_light_direction;",
	"uniform vec3 _gd_light_color;",
	"uniform vec3 _gd_ambient;",
];

const CANVAS_UNIFORMS = [
	"uniform mat4 _gd_canvas_matrix;",
	"uniform mat4 _gd_screen_matrix;",
	"uniform vec2 _gd_texture_pixel_size;",
	"uniform sampler2D TEXTURE;",
	"uniform sampler2D NORMAL_TEXTURE;",
	"uniform sampler2D SPECULAR_SHININESS_TEXTURE;",
];

const SPATIAL_SHARED_GLOBALS = [
	"float TIME;",
	"vec2 VIEWPORT_SIZE;",
	"mat4 MODEL_MATRIX;",
	"mat3 MODEL_NORMAL_MATRIX;",
	"mat4 VIEW_MATRIX;",
	"mat4 INV_VIEW_MATRIX;",
	"mat4 PROJECTION_MATRIX;",
	"mat4 INV_PROJECTION_MATRIX;",
	"vec3 NODE_POSITION_WORLD;",
	"vec3 NODE_POSITION_VIEW;",
	"vec3 CAMERA_POSITION_WORLD;",
	"vec3 CAMERA_DIRECTION_WORLD;",
	"uint CAMERA_VISIBLE_LAYERS;",
	"bool OUTPUT_IS_SRGB;",
	"vec3 EYE_OFFSET;",
	"int VIEW_INDEX;",
	"const int VIEW_MONO_LEFT = 0;",
	"const int VIEW_RIGHT = 1;",
	"vec3 VERTEX;",
	"vec3 NORMAL;",
	"vec3 TANGENT;",
	"vec3 BINORMAL;",
	"vec2 UV;",
	"vec2 UV2;",
	"vec4 COLOR;",
	"float ROUGHNESS;",
];

const SPATIAL_SHARED_INIT = [
	"TIME = _gd_time;",
	"VIEWPORT_SIZE = _gd_viewport_size;",
	"MODEL_MATRIX = _gd_model;",
	"MODEL_NORMAL_MATRIX = transpose(inverse(mat3(_gd_model)));",
	"VIEW_MATRIX = _gd_view;",
	"INV_VIEW_MATRIX = _gd_inv_view;",
	"PROJECTION_MATRIX = _gd_projection;",
	"INV_PROJECTION_MATRIX = _gd_inv_projection;",
	"NODE_POSITION_WORLD = _gd_model[3].xyz;",
	"NODE_POSITION_VIEW = (_gd_view * _gd_model[3]).xyz;",
	"CAMERA_POSITION_WORLD = _gd_inv_view[3].xyz;",
	"CAMERA_DIRECTION_WORLD = -_gd_inv_view[2].xyz;",
	"CAMERA_VISIBLE_LAYERS = 0xFFFFFu;",
	"OUTPUT_IS_SRGB = false;",
	"EYE_OFFSET = vec3(0.0);",
	"VIEW_INDEX = 0;",
	"ROUGHNESS = 1.0;",
];

function varyingCopies(varyings: Varying[], toInterface: boolean): string[] {
	return varyings.map((v) => (toInterface ? `_gdv_${v.name} = ${v.name};` : `${v.name} = _gdv_${v.name};`));
}

function indent(lines: string[]): string {
	return lines.map((l) => "\t" + l).join("\n");
}

function spatialVertex(ctx: StageContext): Wrapped {
	const m = ctx.modes;
	const world = m.has("world_vertex_coords");
	const skip = m.has("skip_vertex_transform");
	const header = [
		"#version 300 es",
		...PRECISION,
		...COMMON,
		...SPATIAL_UNIFORMS,
		"layout(location = 0) in vec3 _gd_a_vertex;",
		"layout(location = 1) in vec3 _gd_a_normal;",
		"layout(location = 2) in vec4 _gd_a_tangent;",
		"layout(location = 3) in vec2 _gd_a_uv;",
		"layout(location = 4) in vec2 _gd_a_uv2;",
		"layout(location = 5) in vec4 _gd_a_color;",
		"out vec3 _gd_v_vertex;",
		"out vec3 _gd_v_normal;",
		"out vec3 _gd_v_tangent;",
		"out vec3 _gd_v_binormal;",
		"out vec2 _gd_v_uv;",
		"out vec2 _gd_v_uv2;",
		"out vec4 _gd_v_color;",
		"layout(location = 6) in vec4 _gd_i_x0;",
		"layout(location = 7) in vec4 _gd_i_x1;",
		"layout(location = 8) in vec4 _gd_i_x2;",
		"layout(location = 9) in vec4 _gd_i_x3;",
		"layout(location = 10) in vec4 _gd_i_color;",
		"layout(location = 11) in vec4 _gd_i_custom;",
		"layout(location = 12) in vec4 _gd_i_state;",
		"uniform bool _gd_particles;",
		"mat4 _gd_vs_model;",
		...SPATIAL_SHARED_GLOBALS,
		"mat4 MODELVIEW_MATRIX;",
		"mat3 MODELVIEW_NORMAL_MATRIX;",
		"vec4 POSITION;",
		"float POINT_SIZE;",
		"vec4 INSTANCE_CUSTOM;",
		"int INSTANCE_ID;",
		"int VERTEX_ID;",
		"vec4 CUSTOM0;",
		"vec4 CUSTOM1;",
		"vec4 CUSTOM2;",
		"vec4 CUSTOM3;",
	];
	const main = [
		"_gd_vs_model = _gd_particles ? _gd_model * mat4(_gd_i_x0, _gd_i_x1, _gd_i_x2, _gd_i_x3) : _gd_model;",
		...SPATIAL_SHARED_INIT.map((l) => l.replace(/_gd_model/g, "_gd_vs_model")),
		"MODELVIEW_MATRIX = _gd_view * _gd_vs_model;",
		"MODELVIEW_NORMAL_MATRIX = mat3(_gd_view) * MODEL_NORMAL_MATRIX;",
		"VERTEX = _gd_a_vertex;",
		"NORMAL = _gd_a_normal;",
		"TANGENT = _gd_a_tangent.xyz;",
		"BINORMAL = cross(_gd_a_normal, _gd_a_tangent.xyz) * _gd_a_tangent.w;",
		"UV = _gd_a_uv;",
		"UV2 = _gd_a_uv2;",
		"COLOR = _gd_particles ? _gd_a_color * _gd_i_color : _gd_a_color;",
		"POSITION = vec4(0.0);",
		"POINT_SIZE = 1.0;",
		"INSTANCE_CUSTOM = _gd_particles ? _gd_i_custom : _gd_instance_custom;",
		"INSTANCE_ID = gl_InstanceID;",
		"VERTEX_ID = gl_VertexID;",
		"CUSTOM0 = vec4(0.0);",
		"CUSTOM1 = vec4(0.0);",
		"CUSTOM2 = vec4(0.0);",
		"CUSTOM3 = vec4(0.0);",
	];
	if (world) {
		main.push(
			"VERTEX = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;",
			"NORMAL = normalize(MODEL_NORMAL_MATRIX * NORMAL);",
			"TANGENT = normalize(MODEL_NORMAL_MATRIX * TANGENT);",
			"BINORMAL = normalize(MODEL_NORMAL_MATRIX * BINORMAL);",
		);
	}
	if (ctx.hasVertex) main.push("vertex();");
	if (!skip) {
		if (world) {
			main.push(
				"VERTEX = (VIEW_MATRIX * vec4(VERTEX, 1.0)).xyz;",
				"NORMAL = mat3(VIEW_MATRIX) * NORMAL;",
				"TANGENT = mat3(VIEW_MATRIX) * TANGENT;",
				"BINORMAL = mat3(VIEW_MATRIX) * BINORMAL;",
			);
		} else {
			main.push(
				"VERTEX = (MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz;",
				"NORMAL = MODELVIEW_NORMAL_MATRIX * NORMAL;",
				"TANGENT = MODELVIEW_NORMAL_MATRIX * TANGENT;",
				"BINORMAL = MODELVIEW_NORMAL_MATRIX * BINORMAL;",
			);
		}
	}
	main.push(
		ctx.vertexIds.has("POSITION") ? "gl_Position = POSITION;" : "gl_Position = PROJECTION_MATRIX * vec4(VERTEX, 1.0);",
		"if (_gd_particles && _gd_i_state.x < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);",
		"gl_PointSize = POINT_SIZE;",
		"_gd_v_vertex = VERTEX;",
		"_gd_v_normal = NORMAL;",
		"_gd_v_tangent = TANGENT;",
		"_gd_v_binormal = BINORMAL;",
		"_gd_v_uv = UV;",
		"_gd_v_uv2 = UV2;",
		"_gd_v_color = COLOR;",
		...varyingCopies(ctx.varyings, true),
	);
	return { header: header.join("\n"), footer: `void main() {\n${indent(main)}\n}` };
}

function spatialFragment(ctx: StageContext): Wrapped {
	const ids = new Set([...ctx.fragmentIds, ...ctx.lightIds]);
	const header = [
		"#version 300 es",
		...PRECISION,
		...COMMON,
		...FRAGMENT_ONLY,
		...SPATIAL_UNIFORMS,
		"in vec3 _gd_v_vertex;",
		"in vec3 _gd_v_normal;",
		"in vec3 _gd_v_tangent;",
		"in vec3 _gd_v_binormal;",
		"in vec2 _gd_v_uv;",
		"in vec2 _gd_v_uv2;",
		"in vec4 _gd_v_color;",
		"layout(location = 0) out vec4 _gd_frag_color;",
		"vec3 _gd_linear_to_srgb(vec3 c) {",
		"\tc = clamp(c, 0.0, 1.0);",
		"\treturn mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThan(c, vec3(0.0031308))));",
		"}",
		...SPATIAL_SHARED_GLOBALS,
		"vec4 FRAGCOORD;",
		"bool FRONT_FACING;",
		"vec3 VIEW;",
		"vec3 LIGHT_VERTEX;",
		"vec2 SCREEN_UV;",
		"vec2 POINT_COORD;",
		"vec3 ALBEDO;",
		"float ALPHA;",
		"float METALLIC;",
		"float SPECULAR;",
		"float RIM;",
		"float RIM_TINT;",
		"float CLEARCOAT;",
		"float CLEARCOAT_GLOSS;",
		"float ANISOTROPY;",
		"vec2 ANISOTROPY_FLOW;",
		"float SSS_STRENGTH;",
		"vec4 SSS_TRANSMITTANCE_COLOR;",
		"float SSS_TRANSMITTANCE_DEPTH;",
		"float SSS_TRANSMITTANCE_BOOST;",
		"vec3 BACKLIGHT;",
		"float AO;",
		"float AO_LIGHT_AFFECT;",
		"vec3 EMISSION;",
		"vec4 FOG;",
		"vec4 RADIANCE;",
		"vec4 IRRADIANCE;",
		"float ALPHA_SCISSOR_THRESHOLD;",
		"float ALPHA_HASH_SCALE;",
		"float ALPHA_ANTIALIASING_EDGE;",
		"vec2 ALPHA_TEXTURE_COORDINATE;",
		"vec3 NORMAL_MAP;",
		"float NORMAL_MAP_DEPTH;",
		"vec3 BENT_NORMAL_MAP;",
		"float DEPTH;",
		"vec3 LIGHT;",
		"vec3 LIGHT_COLOR;",
		"float SPECULAR_AMOUNT;",
		"bool LIGHT_IS_DIRECTIONAL;",
		"float ATTENUATION;",
		"vec3 DIFFUSE_LIGHT;",
		"vec3 SPECULAR_LIGHT;",
	];
	const main = [
		...SPATIAL_SHARED_INIT,
		"FRAGCOORD = vec4(gl_FragCoord.x, _gd_viewport_size.y - gl_FragCoord.y, gl_FragCoord.z, gl_FragCoord.w);",
		"FRONT_FACING = gl_FrontFacing;",
		"VERTEX = _gd_v_vertex;",
		"LIGHT_VERTEX = VERTEX;",
		"VIEW = normalize(-VERTEX);",
		"NORMAL = normalize(_gd_v_normal);",
		"TANGENT = normalize(_gd_v_tangent);",
		"BINORMAL = normalize(_gd_v_binormal);",
	];
	if (ctx.render.cull === "disabled") main.push("if (!gl_FrontFacing) NORMAL = -NORMAL;");
	main.push(
		"UV = _gd_v_uv;",
		"UV2 = _gd_v_uv2;",
		"COLOR = _gd_v_color;",
		"SCREEN_UV = FRAGCOORD.xy / _gd_viewport_size;",
		"POINT_COORD = vec2(0.5);",
		"ALBEDO = vec3(1.0);",
		"ALPHA = 1.0;",
		"METALLIC = 0.0;",
		"SPECULAR = 0.5;",
		"RIM = 0.0;",
		"RIM_TINT = 0.0;",
		"CLEARCOAT = 0.0;",
		"CLEARCOAT_GLOSS = 0.0;",
		"ANISOTROPY = 0.0;",
		"ANISOTROPY_FLOW = vec2(1.0, 0.0);",
		"SSS_STRENGTH = 0.0;",
		"SSS_TRANSMITTANCE_COLOR = vec4(0.0);",
		"SSS_TRANSMITTANCE_DEPTH = 0.0;",
		"SSS_TRANSMITTANCE_BOOST = 0.0;",
		"BACKLIGHT = vec3(0.0);",
		"AO = 1.0;",
		"AO_LIGHT_AFFECT = 0.0;",
		"EMISSION = vec3(0.0);",
		"FOG = vec4(0.0);",
		"RADIANCE = vec4(0.0);",
		"IRRADIANCE = vec4(0.0);",
		"ALPHA_SCISSOR_THRESHOLD = 0.5;",
		"ALPHA_HASH_SCALE = 1.0;",
		"ALPHA_ANTIALIASING_EDGE = 0.0;",
		"ALPHA_TEXTURE_COORDINATE = vec2(0.0);",
		"NORMAL_MAP = vec3(0.5, 0.5, 1.0);",
		"NORMAL_MAP_DEPTH = 1.0;",
		"BENT_NORMAL_MAP = vec3(0.5, 0.5, 1.0);",
		"DEPTH = gl_FragCoord.z;",
		...varyingCopies(ctx.varyings, false),
	);
	if (ctx.hasFragment) main.push("fragment();");
	if (ctx.fragmentIds.has("NORMAL_MAP")) {
		main.push(
			"vec3 _gd_nm = vec3(NORMAL_MAP.xy * 2.0 - 1.0, 0.0);",
			"_gd_nm.z = sqrt(max(0.0, 1.0 - dot(_gd_nm.xy, _gd_nm.xy)));",
			"NORMAL = normalize(mix(NORMAL, TANGENT * _gd_nm.x + BINORMAL * _gd_nm.y + NORMAL * _gd_nm.z, NORMAL_MAP_DEPTH));",
		);
	}
	if (ctx.fragmentIds.has("ALPHA_SCISSOR_THRESHOLD")) main.push("if (ALPHA < ALPHA_SCISSOR_THRESHOLD) discard;", "ALPHA = 1.0;");
	if (ctx.fragmentIds.has("DEPTH")) main.push("gl_FragDepth = DEPTH;");
	if (ctx.render.unshaded) {
		main.push("vec3 _gd_color = ALBEDO;");
	} else {
		main.push(
			"LIGHT = normalize(mat3(_gd_view) * _gd_light_direction);",
			"LIGHT_COLOR = _gd_light_color * PI;",
			"ATTENUATION = 1.0;",
			"LIGHT_IS_DIRECTIONAL = true;",
			"SPECULAR_AMOUNT = 1.0;",
			"DIFFUSE_LIGHT = vec3(0.0);",
			"SPECULAR_LIGHT = vec3(0.0);",
		);
		if (ctx.callLight) {
			main.push("light();");
		} else {
			main.push(
				"float _gd_ndotl = max(dot(NORMAL, LIGHT), 0.0);",
				"DIFFUSE_LIGHT += LIGHT_COLOR * _gd_ndotl * ATTENUATION / PI;",
				"vec3 _gd_half = normalize(LIGHT + VIEW);",
				"float _gd_shininess = exp2(11.0 * (1.0 - ROUGHNESS) + 1.0);",
				"vec3 _gd_f0 = mix(vec3(0.16 * SPECULAR * SPECULAR), ALBEDO, METALLIC);",
				"SPECULAR_LIGHT += LIGHT_COLOR / PI * _gd_f0 * pow(max(dot(NORMAL, _gd_half), 0.0), _gd_shininess) * (_gd_shininess + 8.0) / 8.0 * _gd_ndotl * ATTENUATION;",
			);
		}
		const ambient = ctx.modes.has("ambient_light_disabled") ? "vec3(0.0)" : "_gd_ambient * AO";
		main.push(`vec3 _gd_color = ALBEDO * (1.0 - METALLIC) * (DIFFUSE_LIGHT + ${ambient}) + SPECULAR_LIGHT + EMISSION;`);
	}
	main.push(`_gd_frag_color = vec4(_gd_linear_to_srgb(_gd_color), ${ctx.render.transparent && ids.has("ALPHA") ? "clamp(ALPHA, 0.0, 1.0)" : "1.0"});`);
	return { header: header.join("\n"), footer: `void main() {\n${indent(main)}\n}` };
}

const CANVAS_SHARED_GLOBALS = ["float TIME;", "vec2 UV;", "vec4 COLOR;", "vec2 TEXTURE_PIXEL_SIZE;", "bool AT_LIGHT_PASS;"];
const CANVAS_SHARED_INIT = ["TIME = _gd_time;", "TEXTURE_PIXEL_SIZE = _gd_texture_pixel_size;", "AT_LIGHT_PASS = false;"];

function canvasVertex(ctx: StageContext): Wrapped {
	const m = ctx.modes;
	const world = m.has("world_vertex_coords");
	const skip = m.has("skip_vertex_transform");
	const header = [
		"#version 300 es",
		...PRECISION,
		...COMMON,
		...CANVAS_UNIFORMS,
		"layout(location = 0) in vec3 _gd_a_vertex;",
		"layout(location = 3) in vec2 _gd_a_uv;",
		"layout(location = 5) in vec4 _gd_a_color;",
		"out vec2 _gd_v_uv;",
		"out vec4 _gd_v_color;",
		"out vec2 _gd_v_vertex;",
		...CANVAS_SHARED_GLOBALS,
		"vec2 VERTEX;",
		"float POINT_SIZE;",
		"mat4 MODEL_MATRIX;",
		"mat4 CANVAS_MATRIX;",
		"mat4 SCREEN_MATRIX;",
		"vec4 INSTANCE_CUSTOM;",
		"int INSTANCE_ID;",
		"int VERTEX_ID;",
		"vec4 CUSTOM0;",
		"vec4 CUSTOM1;",
	];
	const main = [
		...CANVAS_SHARED_INIT,
		"VERTEX = _gd_a_vertex.xy;",
		"UV = _gd_a_uv;",
		"COLOR = _gd_a_color;",
		"POINT_SIZE = 1.0;",
		"MODEL_MATRIX = _gd_model;",
		"CANVAS_MATRIX = _gd_canvas_matrix;",
		"SCREEN_MATRIX = _gd_screen_matrix;",
		"INSTANCE_CUSTOM = _gd_instance_custom;",
		"INSTANCE_ID = gl_InstanceID;",
		"VERTEX_ID = gl_VertexID;",
		"CUSTOM0 = vec4(0.0);",
		"CUSTOM1 = vec4(0.0);",
	];
	if (world) main.push("VERTEX = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;");
	if (ctx.hasVertex) main.push("vertex();");
	main.push(
		world || skip ? "vec4 _gd_pos = vec4(VERTEX, 0.0, 1.0);" : "vec4 _gd_pos = MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0);",
		"_gd_pos = CANVAS_MATRIX * _gd_pos;",
		"gl_Position = SCREEN_MATRIX * _gd_pos;",
		"gl_PointSize = POINT_SIZE;",
		"_gd_v_uv = UV;",
		"_gd_v_color = COLOR;",
		"_gd_v_vertex = _gd_pos.xy;",
		...varyingCopies(ctx.varyings, true),
	);
	return { header: header.join("\n"), footer: `void main() {\n${indent(main)}\n}` };
}

function canvasFragment(ctx: StageContext): Wrapped {
	const header = [
		"#version 300 es",
		...PRECISION,
		...COMMON,
		...FRAGMENT_ONLY,
		...CANVAS_UNIFORMS,
		"in vec2 _gd_v_uv;",
		"in vec4 _gd_v_color;",
		"in vec2 _gd_v_vertex;",
		"layout(location = 0) out vec4 _gd_frag_color;",
		...CANVAS_SHARED_GLOBALS,
		"vec4 FRAGCOORD;",
		"vec2 SCREEN_UV;",
		"vec2 SCREEN_PIXEL_SIZE;",
		"vec2 POINT_COORD;",
		"vec2 VERTEX;",
		"vec2 SHADOW_VERTEX;",
		"vec3 LIGHT_VERTEX;",
		"vec3 NORMAL;",
		"vec3 NORMAL_MAP;",
		"float NORMAL_MAP_DEPTH;",
		"vec4 SPECULAR_SHININESS;",
		"vec4 REGION_RECT;",
	];
	const main = [
		...CANVAS_SHARED_INIT,
		"FRAGCOORD = vec4(gl_FragCoord.x, _gd_viewport_size.y - gl_FragCoord.y, gl_FragCoord.z, gl_FragCoord.w);",
		"SCREEN_PIXEL_SIZE = 1.0 / _gd_viewport_size;",
		"SCREEN_UV = FRAGCOORD.xy * SCREEN_PIXEL_SIZE;",
		"POINT_COORD = vec2(0.5);",
		"UV = _gd_v_uv;",
		"VERTEX = _gd_v_vertex;",
		"SHADOW_VERTEX = VERTEX;",
		"LIGHT_VERTEX = vec3(VERTEX, 0.0);",
		"COLOR = _gd_v_color * texture(TEXTURE, UV);",
		"NORMAL = vec3(0.0, 0.0, 1.0);",
		"NORMAL_MAP = vec3(0.5, 0.5, 1.0);",
		"NORMAL_MAP_DEPTH = 1.0;",
		"SPECULAR_SHININESS = vec4(1.0);",
		"REGION_RECT = vec4(0.0, 0.0, 1.0, 1.0);",
		...varyingCopies(ctx.varyings, false),
	];
	if (ctx.hasFragment) main.push("fragment();");
	main.push("_gd_frag_color = COLOR;");
	return { header: header.join("\n"), footer: `void main() {\n${indent(main)}\n}` };
}

export function wrapVertex(ctx: StageContext): Wrapped {
	return ctx.shaderType === "spatial" ? spatialVertex(ctx) : canvasVertex(ctx);
}

export function wrapFragment(ctx: StageContext): Wrapped {
	return ctx.shaderType === "spatial" ? spatialFragment(ctx) : canvasFragment(ctx);
}

/** GLSL ES 3.00 reserved words (and our own entry point) that are legal identifiers in Godot's language. */
export const GLSL_RESERVED = new Set(
	(
		"attribute coherent volatile restrict readonly writeonly resource atomic_uint noperspective patch sample subroutine " +
		"common partition active asm class union enum typedef template this goto inline noinline public static extern " +
		"external interface long short double half fixed unsigned superp input output hvec2 hvec3 hvec4 dvec2 dvec3 dvec4 " +
		"fvec2 fvec3 fvec4 sampler3DRect filter image1D image2D image3D imageCube iimage1D iimage2D iimage3D iimageCube " +
		"uimage1D uimage2D uimage3D uimageCube image1DArray image2DArray iimage1DArray iimage2DArray uimage1DArray " +
		"uimage2DArray imageBuffer iimageBuffer uimageBuffer sampler1D sampler1DShadow sampler1DArray sampler1DArrayShadow " +
		"isampler1D isampler1DArray usampler1D usampler1DArray sampler2DRect sampler2DRectShadow isampler2DRect " +
		"usampler2DRect samplerBuffer isamplerBuffer usamplerBuffer sampler2DMS isampler2DMS usampler2DMS sampler2DMSArray " +
		"isampler2DMSArray usampler2DMSArray sizeof cast namespace using layout centroid invariant precise main"
	).split(" "),
);

/** Transform-feedback outputs of the particles stage, in buffer order (8 x vec4 per particle). */
export const PARTICLE_OUTPUTS = ["_gd_o_x0", "_gd_o_x1", "_gd_o_x2", "_gd_o_x3", "_gd_o_color", "_gd_o_custom", "_gd_o_velocity", "_gd_o_state"];
/** Floats per particle in the simulation buffer. */
export const PARTICLE_FLOATS = 32;

export interface ParticlesContext {
	modes: Set<string>;
	hasStart: boolean;
	hasProcess: boolean;
}

/**
 * Particles: a vertex shader run once per particle (gl_VertexID = INDEX) that reads the previous state from
 * attributes and writes the new one through transform feedback. Emission timing follows Godot 4's particles.glsl:
 * particle i restarts when the system phase (time / lifetime, wrapping) crosses its restart phase.
 */
export function wrapParticles(ctx: ParticlesContext): Wrapped {
	const inputs = ["x0", "x1", "x2", "x3", "color", "custom", "velocity", "state"];
	const header = [
		"#version 300 es",
		...PRECISION,
		...COMMON,
		"uniform float _gd_delta;",
		"uniform float _gd_lifetime;",
		"uniform float _gd_system_phase;",
		"uniform float _gd_prev_system_phase;",
		"uniform float _gd_explosiveness;",
		"uniform float _gd_randomness;",
		"uniform uint _gd_cycle;",
		"uniform uint _gd_max_cycle;",
		"uniform uint _gd_amount;",
		"uniform uint _gd_random_seed;",
		"uniform bool _gd_emitting;",
		"uniform bool _gd_one_shot;",
		"uniform bool _gd_clear;",
		"uniform mat4 _gd_emission_transform;",
		"uniform vec3 _gd_emitter_velocity;",
		...inputs.map((n, k) => `layout(location = ${k}) in vec4 _gd_p_${n};`),
		...PARTICLE_OUTPUTS.map((n) => `out vec4 ${n};`),
		"float TIME;",
		"float LIFETIME;",
		"float DELTA;",
		"uint NUMBER;",
		"uint INDEX;",
		"mat4 EMISSION_TRANSFORM;",
		"uint RANDOM_SEED;",
		"bool ACTIVE;",
		"vec4 COLOR;",
		"vec3 VELOCITY;",
		"mat4 TRANSFORM;",
		"vec4 CUSTOM;",
		"float MASS;",
		...[1, 2, 3, 4, 5, 6].map((k) => `vec4 USERDATA${k};`),
		"const uint FLAG_EMIT_POSITION = 1u;",
		"const uint FLAG_EMIT_ROT_SCALE = 2u;",
		"const uint FLAG_EMIT_VELOCITY = 4u;",
		"const uint FLAG_EMIT_COLOR = 8u;",
		"const uint FLAG_EMIT_CUSTOM = 16u;",
		"vec3 EMITTER_VELOCITY;",
		"float INTERPOLATE_TO_END;",
		"float AMOUNT_RATIO;",
		"bool RESTART;",
		"bool RESTART_POSITION;",
		"bool RESTART_ROT_SCALE;",
		"bool RESTART_VELOCITY;",
		"bool RESTART_COLOR;",
		"bool RESTART_CUSTOM;",
		"bool COLLIDED;",
		"vec3 COLLISION_NORMAL;",
		"float COLLISION_DEPTH;",
		"vec3 ATTRACTOR_FORCE;",
		"bool emit_subparticle(mat4 xform, vec3 velocity, vec4 color, vec4 custom, uint flags) { return false; }",
		"uint _gd_hash(uint x) {",
		"\tx = ((x >> 16u) ^ x) * 0x45d9f3bu;",
		"\tx = ((x >> 16u) ^ x) * 0x45d9f3bu;",
		"\treturn (x >> 16u) ^ x;",
		"}",
	];
	const keep = ctx.modes.has("keep_data");
	const main = [
		"INDEX = uint(gl_VertexID);",
		"TIME = _gd_time;",
		"LIFETIME = _gd_lifetime;",
		"RANDOM_SEED = _gd_random_seed;",
		"EMISSION_TRANSFORM = _gd_emission_transform;",
		"EMITTER_VELOCITY = _gd_emitter_velocity;",
		"INTERPOLATE_TO_END = 0.0;",
		"AMOUNT_RATIO = 1.0;",
		...[1, 2, 3, 4, 5, 6].map((k) => `USERDATA${k} = vec4(0.0);`),
		"COLLIDED = false;",
		"COLLISION_NORMAL = vec3(0.0);",
		"COLLISION_DEPTH = 0.0;",
		"ATTRACTOR_FORCE = vec3(0.0);",
		"TRANSFORM = mat4(_gd_p_x0, _gd_p_x1, _gd_p_x2, _gd_p_x3);",
		"COLOR = _gd_p_color;",
		"CUSTOM = _gd_p_custom;",
		"VELOCITY = _gd_p_velocity.xyz;",
		"MASS = _gd_p_velocity.w;",
		"ACTIVE = _gd_p_state.x > 0.5;",
		"float _gd_age = _gd_p_state.y;",
		"NUMBER = uint(_gd_p_state.z);",
		"if (_gd_clear) { ACTIVE = false; _gd_age = 0.0; }",
		"float _gd_restart_phase = float(INDEX) / float(_gd_amount);",
		"if (_gd_randomness > 0.0) {",
		"\tuint _gd_seed = _gd_cycle;",
		"\tif (_gd_restart_phase >= _gd_system_phase) _gd_seed -= 1u;",
		"\t_gd_seed = _gd_seed * _gd_amount + INDEX;",
		"\t_gd_restart_phase += _gd_randomness * float(_gd_hash(_gd_seed) % 65536u) / 65536.0 / float(_gd_amount);",
		"}",
		"_gd_restart_phase *= 1.0 - _gd_explosiveness;",
		"bool _gd_restart = false;",
		"uint _gd_restart_cycle = _gd_cycle;",
		"float _gd_local_delta = _gd_delta;",
		"if (_gd_emitting && _gd_delta > 0.0) {",
		"\tif (_gd_system_phase > _gd_prev_system_phase) {",
		"\t\tif (_gd_restart_phase >= _gd_prev_system_phase && _gd_restart_phase < _gd_system_phase) {",
		"\t\t\t_gd_restart = true;",
		"\t\t\t_gd_local_delta = (_gd_system_phase - _gd_restart_phase) * _gd_lifetime;",
		"\t\t}",
		"\t} else if (_gd_restart_phase >= _gd_prev_system_phase) {",
		"\t\t_gd_restart = true;",
		"\t\t_gd_restart_cycle = _gd_cycle - 1u;",
		"\t\t_gd_local_delta = (1.0 - _gd_restart_phase + _gd_system_phase) * _gd_lifetime;",
		"\t} else if (_gd_restart_phase < _gd_system_phase) {",
		"\t\t_gd_restart = true;",
		"\t\t_gd_local_delta = (_gd_system_phase - _gd_restart_phase) * _gd_lifetime;",
		"\t}",
		"\tif (_gd_restart_cycle > _gd_max_cycle) {",
		"\t\t_gd_restart = false;",
		"\t\t_gd_local_delta = _gd_delta;",
		"\t}",
		"}",
		"DELTA = _gd_local_delta;",
		"if (_gd_restart) {",
		"\tACTIVE = true;",
		"\t_gd_age = 0.0;",
		"\tNUMBER = _gd_restart_cycle * _gd_amount + INDEX;",
		...(keep
			? []
			: ["\tTRANSFORM = mat4(1.0);", "\tCOLOR = vec4(1.0);", "\tCUSTOM = vec4(0.0);", "\tVELOCITY = vec3(0.0);", "\tMASS = 1.0;"]),
		"}",
		"RESTART = _gd_restart;",
		"RESTART_POSITION = _gd_restart;",
		"RESTART_ROT_SCALE = _gd_restart;",
		"RESTART_VELOCITY = _gd_restart;",
		"RESTART_COLOR = _gd_restart;",
		"RESTART_CUSTOM = _gd_restart;",
		...(ctx.hasStart ? ["if (_gd_restart) start();"] : []),
		...(ctx.hasProcess ? ["if (ACTIVE) process();"] : []),
		...(ctx.modes.has("disable_velocity") ? [] : ["if (ACTIVE) TRANSFORM[3].xyz += VELOCITY * DELTA;"]),
		"if (ACTIVE) _gd_age += DELTA;",
		"if (ACTIVE && _gd_one_shot && _gd_age > _gd_lifetime) ACTIVE = false;",
		"_gd_o_x0 = TRANSFORM[0];",
		"_gd_o_x1 = TRANSFORM[1];",
		"_gd_o_x2 = TRANSFORM[2];",
		"_gd_o_x3 = TRANSFORM[3];",
		"_gd_o_color = COLOR;",
		"_gd_o_custom = CUSTOM;",
		"_gd_o_velocity = vec4(VELOCITY, MASS);",
		"_gd_o_state = vec4(ACTIVE ? 1.0 : 0.0, _gd_age, float(NUMBER), 0.0);",
		"gl_Position = vec4(0.0, 0.0, 0.0, 1.0);",
		"gl_PointSize = 1.0;",
	];
	return { header: header.join("\n"), footer: `void main() {\n${indent(main)}\n}` };
}

/** Fragment shader linked with the particles stage (rasterizer discard: never runs). */
export const PARTICLES_FRAGMENT = "#version 300 es\nprecision highp float;\nout vec4 _gd_unused;\nvoid main() { _gd_unused = vec4(0.0); }";
