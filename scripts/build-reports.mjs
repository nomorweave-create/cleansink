// reports/*.md → src/reports_data.js (эзний апп-д харагдах өдрийн тайлангууд). Тайлан нэмсний дараа ажиллуул.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const dir = new URL("../reports/", import.meta.url);
const files = readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().reverse();
const data = {};
for (const f of files) data[f.slice(0, 10)] = readFileSync(new URL(f, dir), "utf8");
writeFileSync(new URL("../src/reports_data.js", import.meta.url),
  "// Автоматаар үүсгэсэн: scripts/build-reports.mjs. Гараар бүү засаарай.\nexport default " + JSON.stringify(data, null, 0) + ";\n");
console.log("reports:", files.length);
