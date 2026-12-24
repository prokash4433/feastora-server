#!/usr/bin/env node
/**
 * `prestart` guard — make `npm start` deterministic.
 *
 * Two failure modes this prevents:
 *
 *  1. `dist/` missing (fresh clone / failed build) → `node dist/server.js`
 *     used to die with a bare "Cannot find module". Now you get the command
 *     that fixes it.
 *  2. `dist/` stale (source edited after the last build) → the API silently
 *     ran old code, which looks exactly like "my fix didn't work". When
 *     TypeScript is available the guard rebuilds; when it is not (a
 *     production install with `--omit=dev`) it warns loudly instead of
 *     failing, because the prebuilt `dist/` is still runnable.
 *
 * The build itself is always `npm run build`, which cleans `dist/` first so
 * renamed/deleted modules can never linger as runnable leftovers.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distEntry = path.join(root, "dist", "server.js");
const srcDir = path.join(root, "src");

/** Newest modification time under `dir` for the given extensions. */
function newestMtime(dir, extensions) {
  let newest = 0;
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
        newest = Math.max(newest, fs.statSync(full).mtimeMs);
      }
    }
  };
  walk(dir);
  return newest;
}

function tscBinary() {
  const name = process.platform === "win32" ? "tsc.cmd" : "tsc";
  const candidate = path.join(root, "node_modules", ".bin", name);
  return fs.existsSync(candidate) ? candidate : null;
}

function rebuild() {
  const tsc = tscBinary();
  if (!tsc) return false;
  console.log("[start] dist/ is stale — rebuilding before starting…");
  fs.rmSync(path.join(root, "dist"), { recursive: true, force: true });
  execFileSync(tsc, ["-p", "tsconfig.build.json"], { cwd: root, stdio: "inherit" });
  return true;
}

if (!fs.existsSync(distEntry)) {
  if (rebuild()) process.exit(0);
  console.error("\n[start] dist/server.js is missing and TypeScript is not installed.");
  console.error("[start] Run a full install and build first:");
  console.error("          npm install && npm run build\n");
  process.exit(1);
}

const stale = newestMtime(srcDir, [".ts", ".tsx"]) > fs.statSync(distEntry).mtimeMs;
if (!stale) process.exit(0);

if (rebuild()) process.exit(0);

console.warn(
  "\n[start] WARNING: dist/ is older than src/ and TypeScript is not installed" +
    " (production install?), so the API will start with the previous build." +
    " Re-run `npm run build` with devDependencies present to pick up source\n" +
    "        changes.\n",
);
process.exit(0);
