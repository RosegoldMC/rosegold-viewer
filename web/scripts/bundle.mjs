import { compile } from "./compile.mjs";

export function bundle(entry) {
  const sources = new Map();
  const pending = [entry];
  while (pending.length > 0) {
    const name = pending.shift();
    if (sources.has(name)) continue;
    const source = name === "mesh-worker-source"
      ? `exports.MESH_WORKER_SOURCE = ${JSON.stringify(bundle("mesh-worker"))};\n`
      : compile(name, true);
    sources.set(name, source);
    for (const [, path] of source.matchAll(/\brequire\("([^"]*)"\)/g)) {
      const local = /^\.\/([\w-]+)\.js$/.exec(path);
      if (!local) throw new Error(`${name}.ts requires unsupported module ${path}`);
      pending.push(local[1]);
    }
  }
  const modules = [...sources].map(([name, source]) =>
    `  "./${name}.js": (require, exports) => {\n${source}  },`);
  return `(() => {
const modules = {
${modules.join("\n")}
};
const loaded = new Map();
function require(name) {
  if (!loaded.has(name)) {
    const exports = {};
    loaded.set(name, exports);
    modules[name](require, exports);
  }
  return loaded.get(name);
}
require("./${entry}.js");
})();
`;
}
