export type TokenKind = "id" | "num" | "punct" | "pp" | "str";

export interface Token {
	kind: TokenKind;
	text: string;
	start: number;
	end: number;
}

const PUNCT3 = ["<<=", ">>="];
const PUNCT2 = ["++", "--", "<=", ">=", "==", "!=", "&&", "||", "^^", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>"];
const NUMBER = /^(?:0[xX][0-9a-fA-F]+[uU]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fFuU]?)/;
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*/;

/** Tokenizes comment-free source. A preprocessor directive becomes one "pp" token spanning its line. */
export function tokenize(text: string): Token[] {
	const tokens: Token[] = [];
	let i = 0;
	let lineStart = true;
	while (i < text.length) {
		const c = text[i];
		if (c === "\n") {
			lineStart = true;
			i++;
			continue;
		}
		if (c === " " || c === "\t" || c === "\r" || c === "\f" || c === "\v") {
			i++;
			continue;
		}
		if (c === "#" && lineStart) {
			let end = i;
			// a directive continues over lines ending in a backslash
			while (end < text.length && text[end] !== "\n") {
				if (text[end] === "\\" && text[end + 1] === "\n") end++;
				end++;
			}
			tokens.push({ kind: "pp", text: text.slice(i, end), start: i, end });
			i = end;
			continue;
		}
		lineStart = false;
		const rest = text.slice(i, i + 64);
		if (c === '"') {
			const close = text.indexOf('"', i + 1);
			const end = close < 0 ? text.length : close + 1;
			tokens.push({ kind: "str", text: text.slice(i, end), start: i, end });
			i = end;
			continue;
		}
		const num = /[0-9.]/.test(c) ? NUMBER.exec(rest) : null;
		if (num) {
			tokens.push({ kind: "num", text: num[0], start: i, end: i + num[0].length });
			i += num[0].length;
			continue;
		}
		const id = IDENT.exec(rest);
		if (id) {
			tokens.push({ kind: "id", text: id[0], start: i, end: i + id[0].length });
			i += id[0].length;
			continue;
		}
		const p = PUNCT3.find((op) => rest.startsWith(op)) ?? PUNCT2.find((op) => rest.startsWith(op)) ?? c;
		tokens.push({ kind: "punct", text: p, start: i, end: i + p.length });
		i += p.length;
	}
	return tokens;
}

/** Index of the token closing the bracket opened at `open`, or tokens.length if unbalanced. */
export function matchBracket(tokens: Token[], open: number): number {
	const opener = tokens[open].text;
	const closer = opener === "(" ? ")" : opener === "[" ? "]" : "}";
	let depth = 0;
	for (let i = open; i < tokens.length; i++) {
		if (tokens[i].text === opener && tokens[i].kind === "punct") depth++;
		else if (tokens[i].text === closer && tokens[i].kind === "punct") {
			depth--;
			if (depth === 0) return i;
		}
	}
	return tokens.length;
}
