import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const origin = process.env.PRE_RETAIL_ORIGIN;
const localOrigin = "http://127.0.0.1:4190";
const previewOrigin = "https://palkka-pre-retail.pages.dev";
// Production: GitHub Pages serves the same Retail build at /Palkan-laskenta/.
const productionOrigin = "https://naatti21.github.io";
// PALKKA_PRODUCTION=1 builds the production edition. Only main may publish it;
// the local origin is allowed so tests can check the production edition.
const production = process.env.PALKKA_PRODUCTION === "1";
if (origin !== localOrigin && origin !== previewOrigin && origin !== productionOrigin) {
  throw new Error("PRE_RETAIL_ORIGIN must be the local test origin, the pre-retail Pages origin or the production Pages origin.");
}
if (origin === previewOrigin && (production || process.env.GITHUB_REF_NAME !== "pre-retail/v0.1-foundation-20261124")) {
  throw new Error("Pre-retail Pages build only allowed from its dedicated reviewed branch.");
}
if (origin === productionOrigin && (!production || process.env.GITHUB_REF_NAME !== "main")) {
  throw new Error("Production Pages build only allowed from main with PALKKA_PRODUCTION=1.");
}
const output = process.env.PRE_RETAIL_OUTPUT || "_pre-retail";
const environment = production ? "production" : "pre-retail";
const version = production ? "Palkka 0.1" : "Palkka Pre-retail v0.1";
const commit = execFileSync("git", ["rev-parse", "HEAD"], {encoding: "utf8"}).trim();
const inputs = {
  ...Object.fromEntries([
    "app.js", "parser.js", "model.js", "storage.js", "learning.js", "analytics.js",
    "insights.js", "insights-ui.js", "taxcard-forecast.js", "scenario-model.js", "scenario-ui.js",
    "pdf-reader.js", "payslip-layout.js", "payslip-proof.js", "payslip-verify.js", "pay-rows.js", "base-pay.js", "bank-ledger.js", "beta-compact.mjs", "beta-weekend-tracker.mjs", "beta-ledger.mjs",
    "beta-salary-comparison.mjs", "icon-192.png", "icon-512.png",
    "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs",
    "pre-retail/update.mjs", "pre-retail/home.mjs", "pre-retail/home-model.mjs", "pre-retail/csv.mjs", "pre-retail/bank.mjs", "pre-retail/pay-rows-view.mjs", "pre-retail/base-pay-view.mjs", "pre-retail/demo-data.mjs",
    "experiments/year-planner/index.html"
  ].map(path => [path, path])),
  "index.html": "pre-retail/index.html",
  "pre-retail-entry.mjs": "pre-retail/entry.mjs",
  "pre-retail-navigation.mjs": "pre-retail/navigation.mjs",
  "pre-retail-charts.mjs": "pre-retail/charts.mjs",
  "pre-retail-forecast.mjs": "pre-retail/forecast.mjs",
  "pre-retail-target.mjs": "pre-retail/target.mjs",
  "experiments/year-planner/pre-retail-planner.mjs": "pre-retail/planner.mjs",
  "experiments/year-planner/pre-retail-paycheck.mjs": "pre-retail/paycheck.mjs",
  "experiments/year-planner/pre-retail-prefill.mjs": "pre-retail/prefill.mjs",
  "experiments/year-planner/pre-retail-tax-reference-2027.mjs": "pre-retail/tax-reference-2027.mjs",
  "experiments/year-planner/net-reference-2026.mjs": "beta-net-reference-2026.mjs",
  "experiments/year-planner/ab-summary-model.mjs": "beta-ab-summary-model.mjs",
  "experiments/year-planner/ab-summary-v6.mjs": "beta-ab-summary-v6.mjs"
};

const files = new Map();
for (const [target, source] of Object.entries(inputs)) files.set(target, await readFile(source));
const plannerPath = "experiments/year-planner/index.html";
const template = files.get(plannerPath).toString();
const entry = "<!-- planner-product-entry -->";
if (!template.includes(entry)) throw new Error("Planner template is missing its product entry");
files.set(plannerPath, template.replace(entry, [
  '<link rel="stylesheet" href="./pre-retail-planner.css">',
  '<script type="module" src="./pre-retail-planner.mjs"></script>'
].join("\n")));

async function bundleStyles(target, order) {
  const layers = await Promise.all(order.map(path => readFile(path, "utf8")));
  files.set(target, layers.join("\n"));
}
await bundleStyles("styles.css", [
  "styles.css", "pre-retail/legacy-layout.css", "beta-theme-v2.css",
  "beta-cards-v3.css", "beta-info-v4.css", "beta-precision-tokens.css",
  "beta-black-v5.css", "beta-salary-comparison.css", "pre-retail/legacy-import.css"
]);
await bundleStyles("pre-retail.css", ["pre-retail/styles.css", "pre-retail/product.css"]);
await bundleStyles("experiments/year-planner/pre-retail-planner.css", [
  "beta-planner-theme-v2.css", "beta-precision-tokens.css", "beta-planner-black-v5.css", "pre-retail/planner.css",
  "pre-retail/planner-product.css"
]);

const manifest = JSON.parse(await readFile("manifest.webmanifest", "utf8"));
if (production) {
  // Same title as before, so the installed home-screen app keeps its name.
  const page = files.get("index.html").toString();
  const edition = page
    .replace("<title>Palkka Pre-retail v0.1</title>", "<title>Palkka</title>")
    .replace('<small class="retail-edition">PRE-RETAIL 0.1</small>', '<small class="retail-edition">0.1</small>')
    .replace('<p class="retail-version" id="retailVersion">Palkka Pre-retail v0.1</p>', '<p class="retail-version" id="retailVersion">Palkka 0.1</p>');
  if (edition === page || edition.includes("Pre-retail v0.1") || edition.includes("PRE-RETAIL"))
    throw new Error("Production edition labels did not apply");
  files.set("index.html", edition);
}
// Production keeps the old manifest id "./" so an installed Palkka app updates in place.
files.set("manifest.webmanifest", JSON.stringify({
  ...manifest, id: production ? "./" : "./palkka-pre-retail", name: production ? "Palkka" : version,
  short_name: production ? "Palkka" : "Palkka 0.1",
  description: "Paikallinen palkkahistoria ja työviikonloppujen suunnittelu.",
  theme_color: "#09090b", background_color: "#09090b"
}, null, 2));
if (!production) files.set("_headers", "/*\n  X-Robots-Tag: noindex, nofollow\n/sw.js\n  Cache-Control: no-cache\n");

const hash = createHash("sha256").update(origin).update(environment).update(commit).update(await readFile(new URL(import.meta.url)));
const worker = await readFile("pre-retail/sw.js", "utf8");
hash.update(worker);
for (const [path, data] of files) hash.update(path).update(data);
const revision = hash.digest("hex").slice(0, 16);
files.set("pre-retail-config.mjs", `export const origin=${JSON.stringify(origin)}, revision=${JSON.stringify(revision)}, version=${JSON.stringify(version)};\n`);
files.set("build-info.json", JSON.stringify({ version, commit, revision, origin, environment }, null, 2));
// Pages serves directory indexes at the trailing slash. A redirected response
// cached under index.html cannot satisfy a later browser navigation.
const assets = [...files.keys()].filter(path => path !== "_headers")
  .map(path => "./" + path.replace(/(^|\/)index\.html$/, "$1"));
files.set("sw.js", `const CONFIG = ${JSON.stringify({ origin, revision, assets })};\n${worker}`);

await rm(output, {recursive: true, force: true});
for (const [name, data] of files) {
  const path = `${output}/${name}`;
  await mkdir(dirname(path), {recursive: true});
  await writeFile(path, data);
}
console.log(`${version} · ${revision} · ${origin}`);
