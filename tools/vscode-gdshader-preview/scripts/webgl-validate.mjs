// Compiles every repo shader with real WebGL2 in headless Chromium, through the actual webview bundle
// (out/webview.js), and saves a screenshot of each preview.
//
//   node scripts/webgl-validate.mjs [--chrome PATH] [--out DIR]
//
// Chromium: --chrome, $CHROME, or Playwright's cached chrome-headless-shell / Chrome for Testing.
// Talks to it over the DevTools protocol with Node's built-in WebSocket, so no npm dependency.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { findShaders, hasProject, projectRoot, readFile, transpileFile, transpileSource, transpiler } from "../test/helpers.mjs";

const args = process.argv.slice(2);
const argValue = (name) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : undefined;
};
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const outDir = path.resolve(argValue("--out") ?? path.join(root, "out/webgl-validate"));

function findChrome() {
	const explicit = argValue("--chrome") ?? process.env.CHROME;
	if (explicit) return explicit;
	const cache = path.join(os.homedir(), "Library/Caches/ms-playwright");
	const linuxCache = path.join(os.homedir(), ".cache/ms-playwright");
	for (const dir of [cache, linuxCache]) {
		if (!fs.existsSync(dir)) continue;
		for (const entry of fs.readdirSync(dir).sort().reverse()) {
			const candidates = [
				path.join(dir, entry, "chrome-headless-shell-mac-arm64/chrome-headless-shell"),
				path.join(dir, entry, "chrome-headless-shell-mac-x64/chrome-headless-shell"),
				path.join(dir, entry, "chrome-headless-shell-linux64/chrome-headless-shell"),
				path.join(dir, entry, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
			];
			const hit = candidates.find((c) => fs.existsSync(c));
			if (hit) return hit;
		}
	}
	for (const c of ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"]) {
		if (fs.existsSync(c)) return c;
	}
	return null;
}

const MESH_FOR = { "rpg_dome.gdshader": "sphere", "toon.gdshader": "sphere", "toy.gdshader": "sphere", "ragdoll_dissolve.gdshader": "sphere", "rpg_shockwave.gdshader": "plane", "checker.gdshader": "plane", "fog_sea.gdshader": "plane" };

/** What the extension sends with a particles shader (mirrors Preview.particlePreview in src/extension.ts). */
function particlePreview(file, drawChoice) {
	const scene = path.join(projectRoot, "skills/rpg/rpg_rocket.tscn");
	const setup = transpiler.findParticleSetup(file, projectRoot, [scene], readFile);
	const drawPath = drawChoice === undefined ? (setup?.drawShader ?? null) : drawChoice || null;
	const draw = drawPath
		? transpileFile(drawPath)
		: transpiler.transpile({ file: transpiler.FALLBACK_DRAW_FILE, source: transpiler.FALLBACK_DRAW_SHADER, projectRoot, readFile: () => null });
	const drawSource = drawPath ? (drawChoice === undefined ? "scene" : "picked") : "fallback";
	return {
		setup,
		drawPath,
		drawSource,
		draw,
		drawMesh: setup?.drawMesh ?? { kind: "quad", size: drawPath ? [0.4, 0.4] : [0.15, 0.15] },
		choices: [],
		notes: [],
	};
}

/** Frame counts (at 60 fps) after which particle cases are screenshotted. */
const PARTICLE_FRAMES = [20, 60, 150, 300];

const BROKEN = "shader_type spatial;\n\nvoid fragment() {\n\tALBEDO = vec3(not_declared);\n}\n";

async function main() {
	if (!hasProject) throw new Error("project.godot not found next to tools/");
	const chrome = findChrome();
	if (!chrome) {
		console.log("SKIP: no Chromium found (pass --chrome PATH).");
		return;
	}
	fs.mkdirSync(outDir, { recursive: true });

	const cases = findShaders().map((file) => {
		const result = transpileFile(file);
		const c = { name: path.relative(projectRoot, file), result, mesh: MESH_FOR[path.basename(file)] ?? "quad" };
		if (result.shaderType === "particles") c.particles = particlePreview(file);
		return c;
	});
	const rocket = path.join(projectRoot, "skills/rpg/rpg_rocket.gdshader");
	const explosion = path.join(projectRoot, "skills/rpg/rpg_explosion.gdshader");
	cases.push({ name: "rpg_rocket (fallback quads)", result: transpileFile(rocket), particles: particlePreview(rocket, ""), mesh: "quad" });
	cases.push({
		name: "rpg_explosion (picked rpg_fireball draw)",
		result: transpileFile(explosion),
		particles: particlePreview(explosion, path.join(projectRoot, "skills/rpg/rpg_fireball.gdshader")),
		mesh: "quad",
	});
	cases.push({ name: "(deliberately broken)", result: transpileSource(BROKEN), mesh: "quad", broken: true });

	const harness = path.join(outDir, "harness.html");
	fs.writeFileSync(path.join(outDir, "cases.js"), `window.__CASES = ${JSON.stringify(cases)};`);
	fs.writeFileSync(
		harness,
		`<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{--vscode-editor-background:#1e1e1e;--vscode-foreground:#ccc;}</style></head><body>
<script>
window.__GDSHADER_TEST__ = {};
window.__posted = [];
window.acquireVsCodeApi = () => ({ postMessage: (m) => window.__posted.push(m) });
</script>
<script src="cases.js"></script>
<script src="${pathToFileURL(path.join(root, "out/webview.js"))}"></script>
<script>
const tick = () => new Promise((r) => setTimeout(r, 0));
window.__load = async (i) => {
	const c = window.__CASES[i];
	window.__posted = [];
	const mesh = document.querySelector("select");
	mesh.value = c.mesh; mesh.dispatchEvent(new Event("change"));
	window.postMessage({ type: "shader", version: i + 1, fileName: c.name, result: c.result, state: null, particles: c.particles }, "*");
	await tick();
	return window.__status();
};
window.__advance = (frames) => { window.__GDSHADER_TEST__.advance(frames); return window.__status(); };
window.__status = () => {
	const gl = document.querySelector("canvas").getContext("webgl2");
	const p = window.__GDSHADER_TEST__.particles();
	const F = 32, active = [];
	for (let k = 0; k < p.data.length; k += F) if (p.data[k + 28] > 0.5) active.push(p.data.slice(k, k + F));
	const mean = (f) => active.length ? active.reduce((a, d) => a + f(d), 0) / active.length : 0;
	return {
		compiled: window.__posted.find((m) => m.type === "compiled") ?? null,
		glError: gl ? gl.getError() : -1,
		renderer: gl ? gl.getParameter(gl.RENDERER) : "none",
		message: document.getElementById("message").style.display === "flex" ? document.getElementById("message").textContent : "",
		particles: {
			systemTime: p.systemTime,
			total: p.data.length / F,
			active: active.length,
			meanPos: [12, 13, 14].map((o) => mean((d) => d[o])),
			meanScale: mean((d) => Math.hypot(d[0], d[1], d[2])),
			meanColor: [16, 17, 18, 19].map((o) => mean((d) => d[o])),
			meanCustom: [20, 21, 22, 23].map((o) => mean((d) => d[o])),
			maxAge: active.reduce((a, d) => Math.max(a, d[29]), 0),
		},
	};
};
</script></body></html>`,
	);

	const userData = fs.mkdtempSync(path.join(os.tmpdir(), "gdshader-chrome-"));
	const proc = spawn(
		chrome,
		[
			"--headless",
			"--remote-debugging-port=0",
			`--user-data-dir=${userData}`,
			"--allow-file-access-from-files",
			"--use-angle=swiftshader",
			"--enable-unsafe-swiftshader",
			"--window-size=700,900",
			"about:blank",
		],
		{ stdio: ["ignore", "ignore", "pipe"] },
	);
	const wsUrl = await new Promise((resolve, reject) => {
		let buf = "";
		proc.stderr.on("data", (d) => {
			buf += d;
			const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
			if (m) resolve(m[1]);
		});
		proc.on("exit", (code) => reject(new Error(`chrome exited (${code}): ${buf}`)));
		setTimeout(() => reject(new Error("chrome did not start: " + buf)), 15000);
	});
	const port = new URL(wsUrl).port;
	const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
	const page = targets.find((t) => t.type === "page");
	const ws = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise((r) => ws.addEventListener("open", r, { once: true }));
	let id = 0;
	const pending = new Map();
	const consoleErrors = [];
	ws.addEventListener("message", (e) => {
		const msg = JSON.parse(e.data);
		if (msg.id && pending.has(msg.id)) {
			pending.get(msg.id)(msg);
			pending.delete(msg.id);
		} else if (msg.method === "Runtime.exceptionThrown") consoleErrors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
		else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
	});
	const send = (method, params = {}) =>
		new Promise((resolve, reject) => {
			const n = ++id;
			pending.set(n, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
			ws.send(JSON.stringify({ id: n, method, params }));
		});
	const evaluate = async (expression) => {
		const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
		if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
		return r.result.value;
	};

	await send("Runtime.enable");
	await send("Page.enable");
	await send("Emulation.setDeviceMetricsOverride", { width: 700, height: 900, deviceScaleFactor: 1, mobile: false });
	await send("Page.navigate", { url: pathToFileURL(harness).href });
	await new Promise((r) => setTimeout(r, 1500));

	const rows = [];
	let failures = 0;
	const shoot = async (i, c, suffix = "") => {
		const shot = await send("Page.captureScreenshot", { format: "png" });
		const png = path.join(outDir, `${String(i).padStart(2, "0")}-${c.name.replace(/[^\w.-]+/g, "_")}${suffix}.png`);
		fs.writeFileSync(png, Buffer.from(shot.data, "base64"));
		return png;
	};
	const compileStatus = (c, r) => {
		if (c.result.fatal) return r.message ? `not previewable (shown: "${r.message.slice(0, 60)}…")` : "FAIL: fatal message not shown";
		if (!r.compiled) return "FAIL: no compile result";
		const logs = r.compiled.logs.map((l) => l.log).filter(Boolean).join("\n");
		if (c.broken) {
			const log = r.compiled.logs.find((l) => l.stage === "fragment")?.log ?? "";
			const mapped = transpiler.mapGlslLog(log, c.result.fragment.lineMap, "?", "fragment");
			const hit = mapped.find((d) => d.line === 4 && /not_declared/.test(d.message));
			return hit ? `expected error mapped to line 4: ${hit.message}` : `FAIL: error not mapped: ${logs}`;
		}
		if (logs) {
			const mapped = r.compiled.logs.flatMap(({ stage, log }) => {
				const source = stage === "particles" ? c.result.particles : stage === "vertex" || stage === "fragment" ? c.result[stage] : null;
				return log && source ? transpiler.mapGlslLog(log, source.lineMap, "?", stage) : log ? [{ file: "?", line: 0, message: log }] : [];
			}).filter((d) => !/compilation (terminated|errors)/.test(d.message));
			if (mapped.length && mapped.every((d) => d.file !== "?")) {
				return `SOURCE ERROR (the shader's own code, mapped): ${mapped.map((d) => `${path.relative(projectRoot, d.file)}:${d.line} ${d.message}`).join("; ")}`;
			}
			return `FAIL:\n${logs}`;
		}
		return r.glError ? `FAIL: gl error ${r.glError}` : "compiled + drawn, no GL error";
	};
	for (let i = 0; i < cases.length; i++) {
		const c = cases[i];
		let r = await evaluate(`window.__load(${i})`);
		let status = compileStatus(c, r);
		let png;
		if (c.particles && !status.startsWith("FAIL")) {
			let done = 0;
			const samples = [];
			for (const target of PARTICLE_FRAMES) {
				r = await evaluate(`window.__advance(${target - done})`);
				done = target;
				const p = r.particles;
				if (r.glError) status = `FAIL: gl error ${r.glError} at frame ${target}`;
				png = await shoot(i, c, `-f${target}`);
				samples.push(
					`f${target}: t=${p.systemTime.toFixed(2)} active ${p.active}/${p.total} meanPos (${p.meanPos.map((v) => v.toFixed(2)).join(", ")}) scale ${p.meanScale.toFixed(2)} color (${p.meanColor.map((v) => v.toFixed(2)).join(", ")}) custom (${p.meanCustom.map((v) => v.toFixed(2)).join(", ")}) maxAge ${p.maxAge.toFixed(2)}`,
				);
				if (p.active === 0) status = `FAIL: no active particles at frame ${target}`;
			}
			status += "\n    " + samples.join("\n    ");
		} else {
			r = await evaluate("window.__advance(4)");
			if (!status.startsWith("FAIL") && !c.result.fatal && !c.broken && r.glError) status = `FAIL: gl error ${r.glError}`;
			png = await shoot(i, c);
		}
		if (status.startsWith("FAIL")) failures++;
		rows.push({ name: c.name, status, png, renderer: r.renderer });
		console.log(`${status.startsWith("FAIL") ? "✘" : "✔"} ${c.name}: ${status}`);
	}
	console.log(`renderer: ${rows[0]?.renderer}`);
	if (consoleErrors.length) {
		console.log("page errors:\n" + consoleErrors.join("\n"));
		failures++;
	}
	console.log(`screenshots: ${outDir}`);
	ws.close();
	await new Promise((r) => {
		proc.once("exit", r);
		proc.kill();
	});
	try {
		fs.rmSync(userData, { recursive: true, force: true });
	} catch {
		// Chromium can still be flushing its profile; it's a temp folder
	}
	process.exitCode = failures ? 1 : 0;
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
