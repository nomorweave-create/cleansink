// reports/*.md, plans/<хэлтэс>/*.md → src/reports_data.js, src/plans_data.js (эзний апп-д харагдана). Засварын дараа ажиллуул.
import { readdirSync, readFileSync, writeFileSync, statSync, existsSync } from "node:fs";
const root = new URL("../", import.meta.url);
const rdir = new URL("reports/", root);
const reports = {};
for (const f of readdirSync(rdir).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().reverse())
  reports[f.slice(0, 10)] = readFileSync(new URL(f, rdir), "utf8");
writeFileSync(new URL("src/reports_data.js", root),
  "// Автоматаар үүсгэсэн: scripts/build-reports.mjs. Гараар бүү засаарай.\nexport default " + JSON.stringify(reports) + ";\n");
const pdir = new URL("plans/", root);
const plans = [];
if (existsSync(pdir)) for (const d of readdirSync(pdir).sort().filter((x) => statSync(new URL(x, pdir)).isDirectory())) {
  const dd = new URL(d + "/", pdir);
  const files = {};
  for (const f of readdirSync(dd).filter((f) => /^\d{4}(-\d{2})?\.md$/.test(f)).sort().reverse())
    files[f.replace(/\.md$/, "")] = readFileSync(new URL(f, dd), "utf8");
  const first = Object.values(files)[0] || "";
  const name = ((first.match(/^#\s*(.+?)\s+—/m) || [, d])[1]).trim();
  plans.push({ id: d, name, files });
}
writeFileSync(new URL("src/plans_data.js", root),
  "// Автоматаар үүсгэсэн: scripts/build-reports.mjs. Гараар бүү засаарай.\nexport default " + JSON.stringify(plans) + ";\n");
console.log("reports:", Object.keys(reports).length, "plans:", plans.length);
