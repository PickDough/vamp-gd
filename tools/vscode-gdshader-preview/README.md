# GDShader Preview

Live WebGL2 preview of Godot / Redot `.gdshader` files in a VS Code side panel. The shader is transpiled from
Godot's shading language to GLSL ES 3.00 and re-rendered from the unsaved buffer 200 ms after each edit.

## Install

```sh
code --install-extension /Users/user/Documents/vamp-gd/tools/vscode-gdshader-preview/vscode-gdshader-preview.vsix
```

Rebuild the package after changing the source: `npm install && npm run package`.

## Use

Open a `.gdshader` file and run **GDShader: Open Preview to the Side** from the command palette, the preview
button in the editor title bar, or the explorer context menu.

- Drag the view to orbit, scroll to zoom, double-click (or **Reset view**) to reset the camera.
- **Mesh** (spatial): Quad (1x1, facing +Z), Plane (2x2 on the ground), Sphere (radius 0.5), Cube (1x1x1), sized
  like Godot's QuadMesh / PlaneMesh / SphereMesh / BoxMesh defaults.
- **Draw** (canvas_item): a sprite in the middle, or the full panel. Full panel is the default when the shader reads
  `SCREEN_UV` or a `hint_screen_texture` sampler.
- **Background**: dark, light or checker (to see transparency).
- **TIME** play/pause and rewind; **Reset values** returns every uniform, texture and `INSTANCE_CUSTOM` to its default.
- The panel under the view is generated from the uniforms: sliders for `hint_range`, colour pickers for
  `source_color` vec3/vec4, a dropdown for `hint_enum`, checkboxes for bools, number fields for everything else.
  `sampler2D` uniforms choose a built-in texture (white, black, transparent, gray, flat normal, checker, seamless
  value noise, seamless FBM noise, a test pattern for screen textures) or any image in the workspace.
  `INSTANCE_CUSTOM` (and `TEXTURE` for canvas_item) are under **Built-ins**.
- Values are remembered per file in the workspace state.
- Transpile and GLSL compile errors are shown over the view and as VS Code diagnostics on the shader (or on the
  `.gdshaderinc` the error is in). A shader that fails to compile keeps the last working version on screen.

## Supported

- `shader_type canvas_item` and `shader_type spatial`, with `vertex()`, `fragment()` and (spatial) `light()`.
- `render_mode`: `unshaded`, `cull_back` / `cull_front` / `cull_disabled`, `blend_mix` / `blend_add` / `blend_sub` /
  `blend_mul` / `blend_premul_alpha`, `depth_draw_*`, `depth_test_disabled`, `world_vertex_coords`,
  `skip_vertex_transform`, `ambient_light_disabled`. Other modes are accepted and ignored.
- Transparency when the shader writes `ALPHA` (or uses a non-mix blend mode / `depth_prepass_alpha`);
  `ALPHA_SCISSOR_THRESHOLD` discards and draws opaque.
- Uniform hints are parsed and stripped: `hint_range`, `source_color`, `hint_enum`, `hint_default_*`, `hint_normal`,
  `hint_screen_texture`, `hint_depth_texture`, `hint_normal_roughness_texture`, `filter_*` and `repeat_*` (applied
  as WebGL sampler state). Uniform defaults (`= ...`) are evaluated and set from JS.
- `group_uniforms` (shown as sections), `instance uniform` and `global uniform` (treated as plain uniforms),
  `varying` with `flat` / `smooth` and precision qualifiers (also fragment-to-light varyings), arrays, structs,
  overloads, `#define` / `#ifdef`, brace array initializers (`= {a, b}`).
- `#include "res://..."` and relative includes, recursively. `res://` is the folder containing `project.godot`.
  Edits to included files (open buffers or on disk) re-render the preview.
- Built-ins with Godot 4 semantics: `VERTEX` / `NORMAL` / `TANGENT` / `BINORMAL` / `VIEW` in view space in
  spatial `fragment()`; `MODELVIEW_MATRIX` and `POSITION` written in `vertex()` are used; `NORMAL` is flipped on
  back faces with `cull_disabled`; `UV`, `SCREEN_UV` and `FRAGCOORD` have their origin at the top left.
- Spatial lighting: one directional light plus ambient. With a `light()` function it is called with `NORMAL`,
  `LIGHT`, `LIGHT_COLOR` (colour × π, as in Godot), `ATTENUATION`, `VIEW`, `ALBEDO`, ... and the result is
  `ALBEDO * (1 - METALLIC) * (DIFFUSE_LIGHT + ambient) + SPECULAR_LIGHT + EMISSION`. Without one, Lambert diffuse
  and a Blinn-Phong highlight. `unshaded` outputs `ALBEDO` only, as Godot does (`EMISSION` is not added).
- Spatial output is converted from linear to sRGB and `source_color` values are linearised, as in Godot's 3D
  renderer; canvas_item output is not.
- GLSL ES reserved words used as names (`sample`, `filter`, `input`, ...) are renamed.

## Particles (`shader_type particles`)

The process shader runs in WebGL2 as a transform-feedback vertex shader, one invocation per particle, with the
particle state (TRANSFORM, COLOR, CUSTOM, VELOCITY, MASS, ACTIVE, age, NUMBER) ping-ponged between two buffers.

- `start()` runs on the frame a particle is (re)born, then `process()` runs every frame while it is `ACTIVE`
  (including the birth frame, where `RESTART` is true). After `process()`, `TRANSFORM[3].xyz += VELOCITY * DELTA`
  unless `render_mode disable_velocity`. On a restart TRANSFORM is reset to identity, COLOR to white, CUSTOM and
  VELOCITY to zero and MASS to 1, unless `keep_data`. COLOR and CUSTOM persist between frames.
- Emission timing is a port of Godot 4's particles shader: particle `INDEX` restarts when the system phase
  (time / lifetime) passes `INDEX / amount`, randomised by `randomness` and squeezed by `explosiveness`;
  `DELTA` on the birth frame is the fractional remainder. `NUMBER = cycle * amount + INDEX`. `one_shot` emits one
  cycle; its particles go inactive after `lifetime`.
- Built-ins: `LIFETIME`, `DELTA`, `NUMBER`, `INDEX`, `RANDOM_SEED`, `EMISSION_TRANSFORM`, `EMITTER_VELOCITY`,
  `ACTIVE`, `COLOR`, `VELOCITY`, `TRANSFORM`, `CUSTOM`, `MASS`, `RESTART`, `RESTART_*`, `TIME`, `AMOUNT_RATIO` (1.0),
  `USERDATA1..6` (zero), collision/attractor inputs (zero), `emit_subparticle()` (does nothing, returns false).
- The **Emitter** section has the GPUParticles3D settings: amount, lifetime, one_shot, explosiveness, randomness,
  speed_scale, local_coords, draw_order, plus Restart. Preview-only extras: loop a finished one-shot system, and
  move the emitter around a circle (its +Z trailing) to see trails and the effect of local_coords.
- Initial values come from the first `.tscn`/`.tres` in the workspace with a GPUParticles3D whose
  `process_material` uses the shader: its emitter settings, the process material's `shader_parameter/*` values,
  `draw_pass_1` (QuadMesh / PlaneMesh / SphereMesh / BoxMesh with its size) and that mesh's (or the node's
  `material_override`) ShaderMaterial and parameters. A `NoiseTexture2D` parameter becomes the FBM noise texture.
  Without a scene, Godot's GPUParticles3D defaults apply (8 particles, lifetime 1).
- **Draw pass**: the scene's draw shader, any spatial `.gdshader` in the workspace, or none (small camera-facing
  discs tinted by COLOR). The draw shader runs instanced with `MODEL_MATRIX = TRANSFORM` (emitter × TRANSFORM
  with local_coords), `INSTANCE_CUSTOM = CUSTOM` and `COLOR = vertex colour × particle COLOR`; its uniforms get a
  second section in the panel. draw_order view depth sorts back to front on the CPU each frame; lifetime orders
  sort by age.
- Approximate: the simulation steps once per rendered frame with the real frame time (Godot defaults to
  fixed_fps 30 with interpolation); `RANDOM_SEED` is fixed per run and changes on Restart; the emitter's node
  transform from the scene isn't used (it sits at the origin, +Z as the scene's local +Z); `preprocess`,
  `amount_ratio`, sub-emitters, collisions, attractors, trails, `lifetime_randomness` and draw passes 2-4 are
  not simulated; in the draw shader's `fragment()` `MODEL_MATRIX` is the emitter's, not the particle's.

## Not supported / approximate

- `shader_type sky` and `fog`.
- canvas_item `light()` is not called (there are no 2D lights); a warning says so.
- Lighting is an approximation of Godot's: no shadows, GI, reflections, fog, rim, clearcoat, anisotropy or
  subsurface scattering; the default (no `light()`) model is not Godot's Burley/GGX. Blending happens in sRGB
  space, not linear, and there's no tonemapping beyond a clamp.
- Screen, depth and normal-roughness textures are fixed placeholders (a test pattern, "far", a flat normal), not
  the scene behind the mesh.
- `INSTANCE_CUSTOM` is a single editable vec4; `COLOR` (vertex colour) is white; `NODE_POSITION_WORLD` is the origin.
- Cube UVs are 0..1 on every face (Godot's BoxMesh packs faces in a 3x2 atlas).
- Samplers other than `sampler2D` (3D, arrays, cubes, integer samplers) get a 1x1 placeholder and can't be
  changed. Uniform arrays use their default values and can't be edited.
- Functions from GLSL ES 3.10+ that Godot accepts (e.g. `bitfieldExtract`, `packUnorm4x8`) fail to compile and
  are reported as errors. `fma` and the `*Coarse` / `*Fine` derivatives are mapped to ES 3.00 equivalents.
- A uniform default that is not a constant expression (literals, constructors, `PI`/`TAU`/`E`, `+ - * /`) starts at
  zero with a warning.
- A sampler whose name contains "noise" and has no texture hint (or `hint_default_white/black`) previews with the
  FBM noise texture, since such samplers are normally fed a NoiseTexture.

## Development

```sh
npm install
npm run build          # esbuild bundles + tsc type check
npm test               # transpiler, scene-lookup and extension-wiring tests over the project's shaders
                       # (+ glslangValidator if on PATH; a repo shader with errors in its own code is skipped)
npm run validate:webgl # compiles and draws every repo shader in headless Chromium, steps the particle systems
                       # 300 frames and saves screenshots at frames 20/60/150/300 to out/webgl-validate/
npm run package        # builds vscode-gdshader-preview.vsix
```

The folder has a `.gdignore`, so the Redot editor doesn't import `node_modules`.
