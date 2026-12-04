import { tokenize, type Token } from "./lexer";
import type { UniformInfo } from "./types";

const CONSTANTS: Record<string, number> = { PI: Math.PI, TAU: Math.PI * 2, E: Math.E, true: 1, false: 0 };

/** Number of float/int/bool components of a GLSL type, or 0 for samplers and unknown types. */
export function componentCount(type: string): number {
	if (/^(float|int|uint|bool)$/.test(type)) return 1;
	const vec = /^[iub]?vec([234])$/.exec(type);
	if (vec) return Number(vec[1]);
	const mat = /^mat([234])(?:x([234]))?$/.exec(type);
	if (mat) return Number(mat[1]) * Number(mat[2] ?? mat[1]);
	return 0;
}

function constructorCount(name: string): number | null {
	if (name === "float" || name === "int" || name === "uint" || name === "bool") return 1;
	const n = componentCount(name);
	return n > 0 ? n : null;
}

/**
 * Evaluates a constant expression the way a uniform default or hint argument is written: literals, PI/TAU/E,
 * constructors (splat, concatenation, diagonal matrices), unary minus, + - * / and parentheses.
 * Returns null for anything else.
 */
export function evaluateConstant(source: string | Token[]): number[] | null {
	const tokens = typeof source === "string" ? tokenize(source) : source;
	let i = 0;
	const peek = () => tokens[i]?.text;

	const binary = (a: number[], b: number[], op: string): number[] => {
		const n = Math.max(a.length, b.length);
		const out: number[] = [];
		for (let k = 0; k < n; k++) {
			const x = a.length === 1 ? a[0] : a[k];
			const y = b.length === 1 ? b[0] : b[k];
			out.push(op === "+" ? x + y : op === "-" ? x - y : op === "*" ? x * y : x / y);
		}
		return out;
	};

	const construct = (name: string, args: number[][]): number[] => {
		const count = constructorCount(name)!;
		const mat = /^mat([234])$/.exec(name);
		if (args.length === 1 && args[0].length === 1) {
			if (mat) {
				const size = Number(mat[1]);
				return Array.from({ length: count }, (_, k) => (k % (size + 1) === 0 ? args[0][0] : 0));
			}
			return Array(count).fill(args[0][0]);
		}
		const flat = args.flat();
		const out = flat.slice(0, count);
		while (out.length < count) out.push(0);
		if (name.startsWith("int") || name.startsWith("ivec") || name.startsWith("uint") || name.startsWith("uvec")) {
			return out.map(Math.trunc);
		}
		if (name.startsWith("bool") || name.startsWith("bvec")) return out.map((v) => (v ? 1 : 0));
		return out;
	};

	const args = (close: string): number[][] => {
		const list: number[][] = [];
		if (peek() === close) {
			i++;
			return list;
		}
		for (;;) {
			list.push(expr());
			if (peek() === ",") i++;
			else if (peek() === close) {
				i++;
				return list;
			} else throw new Error("expected , or " + close);
		}
	};

	const primary = (): number[] => {
		const t = tokens[i++];
		if (!t) throw new Error("unexpected end");
		if (t.kind === "num") return [Number.parseFloat(t.text.replace(/[fFuU]$/, "")) || (t.text.startsWith("0x") ? Number.parseInt(t.text, 16) : 0)];
		if (t.text === "(") {
			const v = expr();
			if (tokens[i++]?.text !== ")") throw new Error("expected )");
			return v;
		}
		if (t.text === "{") return args("}").flat();
		if (t.kind === "id" && t.text in CONSTANTS) return [CONSTANTS[t.text]];
		if (t.kind === "id" && constructorCount(t.text) !== null) {
			// array constructor: float[](...) / float[3](...)
			if (peek() === "[") {
				while (peek() !== "]" && i < tokens.length) i++;
				i++;
				if (tokens[i++]?.text !== "(") throw new Error("expected (");
				return args(")").flat();
			}
			if (tokens[i++]?.text !== "(") throw new Error("expected (");
			return construct(t.text, args(")"));
		}
		throw new Error("unsupported token " + t.text);
	};

	const unary = (): number[] => {
		if (peek() === "-") {
			i++;
			return unary().map((v) => -v);
		}
		if (peek() === "+") {
			i++;
			return unary();
		}
		return primary();
	};

	const term = (): number[] => {
		let v = unary();
		while (peek() === "*" || peek() === "/") {
			const op = tokens[i++].text;
			v = binary(v, unary(), op);
		}
		return v;
	};

	function expr(): number[] {
		let v = term();
		while (peek() === "+" || peek() === "-") {
			const op = tokens[i++].text;
			v = binary(v, term(), op);
		}
		return v;
	}

	try {
		const v = expr();
		return i === tokens.length ? v : null;
	} catch {
		return null;
	}
}

/** Flattened default for a uniform: its own default, else Godot's zero/identity. */
export function uniformInitialValue(u: UniformInfo): number[] {
	const n = componentCount(u.type) * (u.arraySize || 1);
	if (u.defaultValue && u.defaultValue.length >= n) return u.defaultValue.slice(0, n);
	if (u.defaultValue && u.defaultValue.length === 1) return Array(n).fill(u.defaultValue[0]);
	if (/^mat/.test(u.type)) {
		const size = Number(u.type[3]);
		return Array.from({ length: n }, (_, k) => (k % (size + 1) === 0 ? 1 : 0));
	}
	return Array(n).fill(0);
}
