import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fromSource, root } from "./compile.mjs";
import { bundle } from "./bundle.mjs";

const dist = join(root, "dist");
const outputs = new Map();

for (const name of ["index.html", "viewer.css"]) outputs.set(name, fromSource(name));
outputs.set("viewer-bundle.js", bundle("viewer"));

const check = process.argv.includes("--check");
if (!check) mkdirSync(dist, { recursive: true });
for (const entry of readdirSync(dist, { withFileTypes: true })) {
  if (!entry.isFile() || !outputs.has(entry.name)) throw new Error(`Unexpected path in dist: ${entry.name}`);
}
if (check) {
  for (const [name, contents] of outputs) {
    if (readFileSync(join(dist, name), "utf8") !== contents) throw new Error(`Stale dist/${name}; rebuild frontend`);
  }
} else {
  for (const [name, contents] of outputs) writeFileSync(join(dist, name), contents);
}
