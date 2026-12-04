import * as path from "path";
import type { Diagnostic, LineOrigin, TranspileOptions } from "./types";

export interface Preprocessed {
	lines: string[];
	origins: LineOrigin[];
	includes: string[];
	diagnostics: Diagnostic[];
}

/** Replaces comments with spaces, keeping every newline so line numbers stay put. Strings are left alone. */
export function stripComments(text: string): string {
	let out = "";
	let i = 0;
	while (i < text.length) {
		const c = text[i];
		const n = text[i + 1];
		if (c === '"') {
			const end = text.indexOf('"', i + 1);
			const stop = end < 0 ? text.length : end + 1;
			out += text.slice(i, stop);
			i = stop;
		} else if (c === "/" && n === "/") {
			while (i < text.length && text[i] !== "\n") {
				out += " ";
				i++;
			}
		} else if (c === "/" && n === "*") {
			const end = text.indexOf("*/", i + 2);
			const stop = end < 0 ? text.length : end + 2;
			for (let k = i; k < stop; k++) out += text[k] === "\n" ? "\n" : " ";
			i = stop;
		} else {
			out += c;
			i++;
		}
	}
	return out;
}

const INCLUDE = /^\s*#\s*include\s+"([^"]*)"\s*$/;

export function resolveIncludePath(spec: string, fromFile: string, projectRoot: string): string {
	if (spec.startsWith("res://")) return path.join(projectRoot, spec.slice("res://".length));
	return path.resolve(path.dirname(fromFile), spec);
}

/** Expands #include recursively and records, for every resulting line, the file and line it came from. */
export function preprocess(options: TranspileOptions): Preprocessed {
	const result: Preprocessed = { lines: [], origins: [], includes: [], diagnostics: [] };
	const stack: string[] = [];

	const expand = (file: string, text: string) => {
		stack.push(file);
		const lines = stripComments(text.replace(/\r\n?/g, "\n")).split("\n");
		lines.forEach((line, index) => {
			const origin = { file, line: index + 1 };
			const match = INCLUDE.exec(line);
			if (!match) {
				result.lines.push(line);
				result.origins.push(origin);
				return;
			}
			// keep a blank line in place of the directive so the include's own lines follow it
			result.lines.push("");
			result.origins.push(origin);
			const target = resolveIncludePath(match[1], file, options.projectRoot);
			if (stack.includes(target)) {
				result.diagnostics.push({ ...origin, severity: "error", message: `Recursive #include of "${match[1]}".` });
				return;
			}
			const included = options.readFile(target);
			if (!result.includes.includes(target)) result.includes.push(target);
			if (included === null) {
				result.diagnostics.push({ ...origin, severity: "error", message: `Can't read #include "${match[1]}" (${target}).` });
				return;
			}
			expand(target, included);
		});
		stack.pop();
	};

	expand(options.file, options.source);
	return result;
}
