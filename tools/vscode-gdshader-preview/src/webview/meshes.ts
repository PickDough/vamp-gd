import { cross, dot, normalize, type Vec3 } from "./math";

export interface MeshData {
	positions: number[];
	normals: number[];
	tangents: number[];
	uvs: number[];
	indices: number[];
}

export type MeshKind = "quad" | "plane" | "sphere" | "cube";

function empty(): MeshData {
	return { positions: [], normals: [], tangents: [], uvs: [], indices: [] };
}

function vertex(m: MeshData, p: Vec3, n: Vec3, t: Vec3, uv: [number, number]): number {
	m.positions.push(...p);
	m.normals.push(...n);
	m.tangents.push(...t, 1);
	m.uvs.push(...uv);
	return m.positions.length / 3 - 1;
}

/** Adds a triangle wound counter-clockwise around the vertices' normals. */
function triangle(m: MeshData, a: number, b: number, c: number) {
	const p = (i: number): Vec3 => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
	const n: Vec3 = [0, 1, 2].map((k) => m.normals[a * 3 + k] + m.normals[b * 3 + k] + m.normals[c * 3 + k]) as Vec3;
	const pa = p(a);
	const pb = p(b);
	const pc = p(c);
	const face = cross([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]]);
	if (dot(face, n) < 0) m.indices.push(a, c, b);
	else m.indices.push(a, b, c);
}

/** A grid patch: center + (s - 0.5) * uAxis + (t - 0.5) * vAxis, UV = (s, t). */
function patch(m: MeshData, center: Vec3, uAxis: Vec3, vAxis: Vec3, normal: Vec3, divisions: number) {
	const base = m.positions.length / 3;
	for (let j = 0; j <= divisions; j++) {
		for (let i = 0; i <= divisions; i++) {
			const s = i / divisions;
			const t = j / divisions;
			const p: Vec3 = [0, 1, 2].map((k) => center[k] + (s - 0.5) * uAxis[k] + (t - 0.5) * vAxis[k]) as Vec3;
			vertex(m, p, normal, normalize(uAxis), [s, t]);
		}
	}
	const row = divisions + 1;
	for (let j = 0; j < divisions; j++) {
		for (let i = 0; i < divisions; i++) {
			const a = base + j * row + i;
			triangle(m, a, a + row, a + row + 1);
			triangle(m, a, a + row + 1, a + 1);
		}
	}
}

/** Godot's QuadMesh: 1x1, facing +Z, UV (0,0) at the top left. */
function quad(): MeshData {
	const m = empty();
	patch(m, [0, 0, 0], [1, 0, 0], [0, -1, 0], [0, 0, 1], 8);
	return m;
}

/** Godot's PlaneMesh: 2x2 on the XZ plane facing +Y, UV (0,0) at -X -Z. */
function plane(): MeshData {
	const m = empty();
	patch(m, [0, 0, 0], [2, 0, 0], [0, 0, 2], [0, 1, 0], 32);
	return m;
}

/** Godot's BoxMesh is 1x1x1; each face here gets the full 0..1 UV range (Godot packs them into a 3x2 atlas). */
function cube(): MeshData {
	const m = empty();
	const faces: [Vec3, Vec3, Vec3][] = [
		[[0, 0, 1], [1, 0, 0], [0, -1, 0]],
		[[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
		[[1, 0, 0], [0, 0, -1], [0, -1, 0]],
		[[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
		[[0, 1, 0], [1, 0, 0], [0, 0, 1]],
		[[0, -1, 0], [1, 0, 0], [0, 0, -1]],
	];
	for (const [n, u, v] of faces) patch(m, [n[0] * 0.5, n[1] * 0.5, n[2] * 0.5], u, v, n, 4);
	return m;
}

/** Godot's SphereMesh: radius 0.5, U around the equator, V from the top (0) to the bottom (1). */
function sphere(): MeshData {
	const m = empty();
	const segments = 64;
	const rings = 32;
	for (let j = 0; j <= rings; j++) {
		const v = j / rings;
		const theta = v * Math.PI;
		for (let i = 0; i <= segments; i++) {
			const u = i / segments;
			const phi = u * Math.PI * 2;
			const n: Vec3 = [-Math.sin(theta) * Math.sin(phi), Math.cos(theta), -Math.sin(theta) * Math.cos(phi)];
			vertex(m, [n[0] * 0.5, n[1] * 0.5, n[2] * 0.5], n, [-Math.cos(phi), 0, Math.sin(phi)], [u, v]);
		}
	}
	const row = segments + 1;
	for (let j = 0; j < rings; j++) {
		for (let i = 0; i < segments; i++) {
			const a = j * row + i;
			if (j > 0) triangle(m, a, a + row, a + 1);
			if (j < rings - 1) triangle(m, a + 1, a + row, a + row + 1);
		}
	}
	return m;
}

export function buildMesh(kind: MeshKind): MeshData {
	switch (kind) {
		case "plane":
			return plane();
		case "sphere":
			return sphere();
		case "cube":
			return cube();
		default:
			return quad();
	}
}

/** Canvas quad in pixels: (x0, y0) top left to (x1, y1), UV (0,0) at the top left. */
export function canvasQuad(x0: number, y0: number, x1: number, y1: number): MeshData {
	return {
		positions: [x0, y0, 0, x0, y1, 0, x1, y1, 0, x1, y0, 0],
		normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
		tangents: [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1],
		uvs: [0, 0, 0, 1, 1, 1, 1, 0],
		indices: [0, 1, 2, 0, 2, 3],
	};
}
