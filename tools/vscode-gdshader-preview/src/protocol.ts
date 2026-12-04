import type { ParticleSetup } from "./transpiler/scene";
import type { TranspileResult } from "./transpiler/types";

export type MeshKind = "quad" | "plane" | "sphere" | "cube";
export type Background = "dark" | "light" | "checker";

export interface TextureChoice {
	/** A procedural texture name, or "image" with `path` (absolute). */
	kind: string;
	path?: string;
}

/** Per-file preview settings kept in workspaceState. */
export interface PreviewState {
	values: Record<string, { type: string; value: number[] }>;
	textures: Record<string, TextureChoice>;
	instanceCustom: number[];
	mesh: MeshKind;
	background: Background;
	playing: boolean;
	/** canvas_item: draw a sprite in the middle, or cover the whole panel (default when the shader reads the screen). */
	canvasMode?: "sprite" | "fullscreen";
	/** particles: GPUParticles3D settings edited in the panel (missing = from the scene, else Godot defaults). */
	emitter?: Partial<EmitterState>;
	/** particles: draw shader path; "" = none (fallback quads); missing = the scene's draw pass. */
	drawShader?: string;
}

export interface EmitterState {
	amount: number;
	lifetime: number;
	oneShot: boolean;
	explosiveness: number;
	randomness: number;
	speedScale: number;
	localCoords: boolean;
	drawOrder: number;
	loopOneShot: boolean;
	motion: "static" | "circle";
}

export interface ParticlePreview {
	setup: ParticleSetup | null;
	/** Draw shader in use (absolute path), or null for the built-in fallback. */
	drawPath: string | null;
	drawSource: "scene" | "picked" | "fallback";
	draw: TranspileResult;
	drawMesh: { kind: MeshKind; size: number[] };
	/** spatial .gdshader files in the workspace. */
	choices: { path: string; label: string }[];
	notes: string[];
}

export type CompileStage = "vertex" | "fragment" | "link" | "particles" | "particles-link" | "draw-vertex" | "draw-fragment" | "draw-link";

export interface ShownDiagnostic {
	/** Path relative to the workspace (or base name). */
	file: string;
	line: number;
	message: string;
	severity: "error" | "warning";
}

export type ToWebview =
	| { type: "shader"; version: number; fileName: string; result: TranspileResult; state: PreviewState | null; particles?: ParticlePreview }
	| { type: "image"; path: string; label: string; mime: string; base64: string }
	| { type: "diagnostics"; version: number; items: ShownDiagnostic[] }
	| { type: "texturePicked"; uniform: string; path: string };

export type FromWebview =
	| { type: "ready" }
	| { type: "compiled"; version: number; logs: { stage: CompileStage; log: string }[] }
	| { type: "setDrawShader"; path: string | null }
	| { type: "saveState"; state: PreviewState }
	| { type: "pickImage"; uniform: string }
	| { type: "loadImage"; path: string };
