import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
export const transpiler = require("../out/transpiler.cjs");

const here = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(here, "../../..");
export const hasProject = fs.existsSync(path.join(projectRoot, "project.godot"));

export function readFile(file) {
	try {
		return fs.readFileSync(file, "utf8");
	} catch {
		return null;
	}
}

export function transpileFile(file) {
	return transpiler.transpile({ file, source: fs.readFileSync(file, "utf8"), projectRoot, readFile });
}

export function transpileSource(source, extraFiles = {}) {
	const file = path.join(projectRoot, "virtual/test.gdshader");
	return transpiler.transpile({
		file,
		source,
		projectRoot,
		readFile: (f) => (f in extraFiles ? extraFiles[f] : readFile(f)),
	});
}

/** Every .gdshader / .gdshaderinc in the project, skipping hidden folders, node_modules and .gdignore'd folders. */
export function findShaders(dir = projectRoot, out = []) {
	if (fs.existsSync(path.join(dir, ".gdignore")) && dir !== projectRoot) return out;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) findShaders(full, out);
		else if (entry.name.endsWith(".gdshader")) out.push(full);
	}
	return out.sort();
}

let glslang;
export function glslangPath() {
	if (glslang !== undefined) return glslang;
	const which = spawnSync("which", ["glslangValidator"], { encoding: "utf8" });
	glslang = which.status === 0 ? which.stdout.trim() : null;
	return glslang;
}

/** Runs glslangValidator on one stage; returns the log ("" when it compiled). */
export function glslangValidate(code, stage) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gdshader-"));
	const file = path.join(dir, `shader.${stage === "vertex" ? "vert" : "frag"}`);
	fs.writeFileSync(file, code);
	try {
		execFileSync(glslangPath(), [file], { encoding: "utf8" });
		return "";
	} catch (error) {
		return String(error.stdout || error.message);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}
