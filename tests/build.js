/** Builds src/ into a CommonJS bundle that imports the test stub instead of Obsidian. */
const path = require("node:path");
const esbuild = require("esbuild");

const REPO = path.resolve(__dirname, "..");

async function buildTestBundle() {
  await esbuild.build({
    entryPoints: [path.join(REPO, "tests/entry.js")],
    bundle: true,
    format: "cjs",
    target: "es2020",
    platform: "node",
    outfile: path.join(REPO, "tests/.build/plugin.cjs"),
    alias: { obsidian: path.join(REPO, "tests/stubs/obsidian.js") },
    logLevel: "error",
  });
}

module.exports = { buildTestBundle };

if (require.main === module) {
  buildTestBundle().catch((e) => { console.error(e); process.exit(1); });
}
