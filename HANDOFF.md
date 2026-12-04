# vamp-gd: handoff for a new chat

## Project
A 3D bullet-heaven / survivors-like game in **Redot 26.3** (a Godot 4 fork, Forward+ renderer) written in GDScript, with Redot-only syntax: `trait_name`/`uses`, `struct_name`, nullable `T?`. It has a toon look: two-tone matte lighting (`assets/shaders/toon_light.gdshaderinc`), thick outlines, and ragdolls that dissolve away. Enemies are drawn as a MultiMesh crowd driven by a threaded `Hive`.

- **Layers:** `core/` → `data/` → `actors/` and `skills/` → `world/` → `run/` → `ui/`, and dependencies only point down. See `ARCHITECTURE.md`.
- **DI:** services are looked up with `DI.get_instance(Type)` in `_enter_tree()`, and scenes are built with `DI.instantiate(Script)`. Those scenes must be listed in `core/di/di.tscn`.
- **Skills:** `uses Skill` (in `data/skills/skill.gd`), with `SkillStats` resources and an `upgrade_pool`. The player starts with no skills. `Run.default_skill` in `run/run.tscn` (currently RPG) gives one.
- **Hits:** the `HitInfo` struct has `amount`, `is_critical`, `hit_point`, `hit_force`, `time_offset` and `knockback_duration`. `OnHitEffect` applies the knockback (delayed by `time_offset`) and the red flash.

## Rules
- **Lint before calling anything done:**
  - `python3 tools/lint/gdformat.py --check FILES`
  - `python3 tools/lint/lint.py`
  - The only comment allowed is the script's `##` doc comment.
- **Specs** (gspec, scene specs in `spec/`), run headless:
  `/Applications/Redot_mono.app/Contents/MacOS/Redot --headless --path . res://addons/gspec/runner.tscn [-- res://spec/file_spec.gd]`
  Specs start the player with no skills and add them with `give_skill(player, scene_path)`.
- **Shader lessons:** Claude adds and wires the uniforms; the user writes the shader logic. The user wants gameplay GDScript written for them.

## Current state (main @ 9de9604, pushed)
- **RPG skill** (`skills/rpg/`):
  - `rpg_skill.gd` fires rockets at the nearest enemies.
  - `rpg_rocket.gd` launches the rocket up, steers it onto the target position, and explodes it within `stats.area`. The push falls off with distance and spreads by `explosion_spread_speed`.
- **Smoke trail:**
  - `rpg_rocket.gdshader` is the particle shader. Its `CUSTOM` channels are: x = spin, y = age, z = heat, w = random scale. `COLOR.a` is the puff's presence.
  - `rpg_smoke.gdshader` is the toon draw shader: a lumpy noise ball with an antialiased edge, a fake-sphere two-tone light, a thin outline band, HDR glow on hot puffs, and a burn-away fade.
- **Open notes:**
  - `fire_glow` and `fire_end` are too high, so environment bloom blurs the trail. Suggested values: `fire_end` ≈ 0.25, `fire_glow` ≈ 1–1.5.
  - `OnHitEffect` still draws a debug `DeDraw` arrow on every hit.
  - The rocket's `_push_for` applies `explosion_force` twice.
  - The rocket no longer leaves its smoke behind on impact.
  - The hit flash code works in specs. In game, most rocket hits kill outright (two 8-damage hits against 10 HP), so no flash is visible.
  - Not started: the explosion effect (one-shot burst, spherical emission) and a smoke performance pass (overdraw, amount × rockets).
- **Uncommitted work in progress** (user's own, not done in this chat): player slide (`actors/player/player_slide.gd`), player model, Blender files, `project.godot`.
