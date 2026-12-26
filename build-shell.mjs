import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const assets = [
  "/",
  ...readdirSync("dist/assets")
    .sort()
    .map((x) => "/assets/" + x),
];
const template = readFileSync("worker.js", "utf8");
const id = createHash("sha256")
  .update(template)
  .update(readFileSync("dist/index.html"))
  .update(JSON.stringify(assets))
  .digest("hex")
  .slice(0, 20);
writeFileSync(
  "dist/worker.js",
  `const CACHE="edumate-shell-${id}",FILES=${JSON.stringify(assets)};\n` +
    template,
);
