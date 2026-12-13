import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { availableParallelism, cpus, platform, release } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { values } = parseArgs({ options: {
  "source-dir": { type: "string", default: join(root, "src") },
  playwright: { type: "string" },
  browser: { type: "string" },
  runs: { type: "string", default: "3" },
  width: { type: "string", default: "1280" },
  height: { type: "string", default: "720" },
  dpr: { type: "string", default: "1" },
  output: { type: "string" },
  headed: { type: "boolean", default: false },
  help: { type: "boolean", default: false },
} });
if (values.help) {
  console.log(`Usage: node web/scripts/replay-run.mjs [options]
  --source-dir PATH  Read an immutable snapshot of these TypeScript sources
  --playwright PATH  Absolute path to a scratch-installed playwright/index.mjs
  --browser PATH     Browser executable (otherwise Playwright's Chromium)
  --runs N           Repeated fresh-context replays (default 3)
  --width N --height N --dpr N  Identical display settings for comparisons
  --output PATH      Save measurements as JSON (otherwise print to stdout)
  --headed           Use a visible browser instead of headless

The harness is served on loopback only and never changes web/dist.
Install Playwright outside the project, then pass its absolute module path.
Compare source snapshots on the same machine and browser with the same options.
Each run takes approximately 11 seconds. GPU time is separate from CPU submission.`);
  process.exit(0);
}
const runs = Number(values.runs), width = Number(values.width), height = Number(values.height), dpr = Number(values.dpr);
if (![runs, width, height].every(n => Number.isSafeInteger(n) && n > 0) || !Number.isFinite(dpr) || dpr <= 0) throw new Error("Expected positive run count, viewport dimensions, and DPR");
const sourceDir = resolve(values["source-dir"]);
const sources = new Map();
const hash = createHash("sha256");
for (const name of (await readdir(sourceDir)).filter(name => name.endsWith(".ts")).sort()) {
  const text = await readFile(join(sourceDir, name), "utf8");
  hash.update(name).update("\0").update(text).update("\0");
  sources.set(`/source/${name.replace(/\.ts$/, ".js")}`, ts.transpileModule(text, { compilerOptions: {
    module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022, newLine: ts.NewLineKind.LineFeed,
  } }).outputText);
}
const files = new Map();
files.set("/test/replay-browser.mjs", await readFile(join(root, "scripts", "replay-browser.mjs"), "utf8"));
files.set("/test/replay-fixture.mjs", await readFile(join(root, "test", "replay-fixture.mjs"), "utf8"));
const fixtureHash = createHash("sha256").update(files.get("/test/replay-fixture.mjs")).digest("hex");
const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Terrain replay</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%}</style></head><body><canvas></canvas><script type="module" src="/test/replay-browser.mjs"></script></body></html>';
const server = createServer((request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  const content = path === "/" ? html : sources.get(path) ?? files.get(path);
  response.writeHead(content === undefined ? 404 : 200, { "Content-Type": path === "/" ? "text/html" : "text/javascript", "Cache-Control": "no-store" });
  response.end(content ?? "Not found");
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  const modulePath = values.playwright ? pathToFileURL(resolve(values.playwright)).href : "playwright";
  let playwright;
  try { playwright = await import(modulePath); }
  catch (error) { throw new Error("Playwright is not installed here. Install it in a scratch directory and pass --playwright /absolute/path/node_modules/playwright/index.mjs", { cause: error }); }
  browser = await playwright.chromium.launch({ headless: !values.headed, executablePath: values.browser });
  const results = [];
  for (let run = 1; run <= runs; run++) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(() => window.replayResult, undefined, { timeout: 30_000, polling: 100 });
      const result = await page.evaluate(() => window.replayResult);
      if (errors.length) throw new Error(`Replay browser errors: ${errors.join("; ")}`);
      if (!result.firstVisibleTerrain) throw new Error("Replay submitted no pixel-verified visible terrain");
      results.push({ run, ...result });
      console.error(`Run ${run}/${runs}: first terrain ${result.firstVisibleTerrain.ms.toFixed(1)} ms; churn p95 ${result.phases["terrain-churn"].frameIntervalsMs.p95.toFixed(1)} ms; mesh ${result.cpuMeshTotalMs.toFixed(1)} ms; pending ${result.outstandingSections}`);
    } finally { await context.close(); }
  }
  const result = {
    capturedAt: new Date().toISOString(), sourceDir, sourceSha256: hash.digest("hex"), fixtureSha256: fixtureHash,
    machine: { platform: platform(), release: release(), cpu: cpus()[0]?.model, availableParallelism: availableParallelism() },
    browserVersion: browser.version(), headed: values.headed, results,
  };
  const json = JSON.stringify(result, null, 2) + "\n";
  if (values.output) await writeFile(resolve(values.output), json);
  else console.log(json);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
