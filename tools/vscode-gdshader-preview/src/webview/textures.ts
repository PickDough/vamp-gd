/** Built-in textures generated in JS, as RGBA8 pixels (row 0 is UV v = 0, the top). */
export type ProceduralKind = "white" | "black" | "transparent" | "gray" | "normal" | "checker" | "value_noise" | "fbm" | "screen" | "depth" | "normal_roughness";

export const PROCEDURAL_LABELS: Record<ProceduralKind, string> = {
	white: "White",
	black: "Black",
	transparent: "Transparent",
	gray: "Gray 50%",
	normal: "Flat normal",
	checker: "Checker",
	value_noise: "Value noise (seamless)",
	fbm: "FBM noise (seamless)",
	screen: "Test pattern (screen)",
	depth: "Depth (far)",
	normal_roughness: "Normal-roughness (flat)",
};

export interface Pixels {
	width: number;
	height: number;
	data: Uint8Array;
}

function solid(r: number, g: number, b: number, a: number): Pixels {
	return { width: 4, height: 4, data: new Uint8Array(4 * 16).map((_, i) => [r, g, b, a][i % 4]) };
}

function fill(size: number, f: (u: number, v: number) => [number, number, number, number]): Pixels {
	const data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const c = f((x + 0.5) / size, (y + 0.5) / size);
			const o = (y * size + x) * 4;
			for (let k = 0; k < 4; k++) data[o + k] = Math.max(0, Math.min(255, Math.round(c[k] * 255)));
		}
	}
	return { width: size, height: size, data };
}

function hash(x: number, y: number, seed: number): number {
	let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967295;
}

/** Value noise on a lattice that wraps every `period` cells, so the texture tiles seamlessly. */
function valueNoise(u: number, v: number, period: number, seed: number): number {
	const x = u * period;
	const y = v * period;
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const fx = x - x0;
	const fy = y - y0;
	const sx = fx * fx * (3 - 2 * fx);
	const sy = fy * fy * (3 - 2 * fy);
	const w = (a: number) => ((a % period) + period) % period;
	const h = (i: number, j: number) => hash(w(x0 + i), w(y0 + j), seed);
	const a = h(0, 0) + (h(1, 0) - h(0, 0)) * sx;
	const b = h(0, 1) + (h(1, 1) - h(0, 1)) * sx;
	return a + (b - a) * sy;
}

function fbm(u: number, v: number): number {
	let sum = 0;
	let amp = 0.5;
	let norm = 0;
	for (let o = 0; o < 5; o++) {
		sum += valueNoise(u, v, 4 << o, o + 1) * amp;
		norm += amp;
		amp *= 0.5;
	}
	return sum / norm;
}

const cache = new Map<ProceduralKind, Pixels>();

export function procedural(kind: ProceduralKind): Pixels {
	const hit = cache.get(kind);
	if (hit) return hit;
	let p: Pixels;
	switch (kind) {
		case "black":
			p = solid(0, 0, 0, 255);
			break;
		case "transparent":
			p = solid(0, 0, 0, 0);
			break;
		case "gray":
			p = solid(128, 128, 128, 255);
			break;
		case "normal":
		case "normal_roughness":
			p = solid(128, 128, 255, 255);
			break;
		case "depth":
			p = solid(255, 255, 255, 255);
			break;
		case "checker":
			p = fill(256, (u, v) => {
				const c = (Math.floor(u * 8) + Math.floor(v * 8)) % 2 ? 0.35 : 0.8;
				return [c, c, c, 1];
			});
			break;
		case "value_noise":
			p = fill(256, (u, v) => {
				const n = valueNoise(u, v, 16, 7);
				return [n, n, n, 1];
			});
			break;
		case "fbm":
			p = fill(256, (u, v) => {
				const n = fbm(u, v);
				return [n, n, n, 1];
			});
			break;
		case "screen":
			p = fill(512, (u, v) => {
				const grid = Math.min(Math.abs(((u * 16) % 1) - 0.5), Math.abs(((v * 16) % 1) - 0.5)) < 0.04 ? 0.6 : 1;
				const bars = Math.floor(u * 7);
				const bar = [
					[1, 1, 1],
					[1, 1, 0],
					[0, 1, 1],
					[0, 1, 0],
					[1, 0, 1],
					[1, 0, 0],
					[0, 0, 1],
				][bars];
				const top = v < 0.5;
				const c = top ? bar.map((x) => 0.15 + 0.75 * x) : [u, 0.4 + 0.3 * Math.sin(u * 20), 1 - v];
				return [c[0] * grid, c[1] * grid, c[2] * grid, 1];
			});
			break;
		default:
			p = solid(255, 255, 255, 255);
	}
	cache.set(kind, p);
	return p;
}
