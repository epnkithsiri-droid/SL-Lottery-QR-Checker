import fs from "node:fs";
import { execSync } from "node:child_process";

const diff = execSync("git status --porcelain results.json", { encoding: "utf8" }).trim();
if (!diff) {
  console.log("results.json unchanged; skipping sw.js bump.");
  process.exit(0);
}

const swPath = "sw.js";
let swCode = fs.readFileSync(swPath, "utf8");

swCode = swCode.replace(
  /(CACHE_NAME\s*=\s*["'])([^"']+)(["'])/,
  (_, prefix, current, suffix) => {
    const match = current.match(/^(.*?)(\d+)$/);
    const nextVal = match ? `${match[1]}${Number(match[2]) + 1}` : `${current}-${Date.now()}`;
    return `${prefix}${nextVal}${suffix}`;
  }
);

fs.writeFileSync(swPath, swCode, "utf8");
console.log("Bumped sw.js CACHE_NAME.");
